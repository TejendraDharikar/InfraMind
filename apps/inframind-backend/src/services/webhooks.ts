import { isIP } from "node:net";
import type { Server, Webhook } from "@prisma/client";
import { webhookEvents, type TWebhookEvent } from "@inframind/contract";
import prisma from "../db";
import { env } from "../config/env";
import { UNUSUAL_ALERT_TYPE } from "./baseline";

/** Raised by heartbeat.ts, which imports this file. */
const OFFLINE_TYPE = "offline";

interface AlertLike {
  severity: string;
  type?: string;
  message: string;
}

/** Where a webhook URL points, which decides the shape of the message. */
export type WebhookFlavor = "slack" | "discord" | "json";

export const webhookFlavor = (url: string): WebhookFlavor => {
  try {
    const { hostname, pathname } = new URL(url);
    if (hostname === "hooks.slack.com") return "slack";
    if (
      /^(?:(?:ptb|canary)\.)?discord(?:app)?\.com$/.test(hostname) &&
      pathname.startsWith("/api/webhooks/")
    ) {
      return "discord";
    }
  } catch {
    // An unparsable URL is refused by isDeliverableUrl; the flavor is moot.
  }
  return "json";
};

/**
 * Refuses URLs that would make the backend call itself or a private network:
 * anyone can register and add webhooks to their own organisation. Checks the
 * URL as written (host names and IP literals); it does not resolve DNS.
 */
export const isDeliverableUrl = (url: string): boolean => {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
  const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".internal") ||
    host.endsWith(".local")
  ) {
    return false;
  }
  const version = isIP(host);
  if (version === 4) {
    const [a, b] = host.split(".").map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
      (a === 169 && b === 254) || // link-local, cloud metadata
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  if (version === 6) {
    return !(
      host === "::" ||
      host === "::1" ||
      host.startsWith("fc") ||
      host.startsWith("fd") ||
      host.startsWith("fe80") ||
      host.startsWith("::ffff:")
    );
  }
  return true;
};

const SEVERITY_MARK: Record<string, string> = {
  CRITICAL: "🔴",
  WARNING: "🟠",
  INFO: "🔵",
};

/** The alert batch as plain text, one line per alert, with a dashboard link. */
export const alertText = (serverName: string, alerts: AlertLike[]) => {
  const shown = alerts.slice(0, 10);
  const lines = shown.map(
    (a) => `${SEVERITY_MARK[a.severity] ?? "•"} ${a.severity}: ${a.message}`,
  );
  if (alerts.length > shown.length) {
    lines.push(`…and ${alerts.length - shown.length} more`);
  }
  const heading = `Inframind: ${alerts.length} new alert${alerts.length === 1 ? "" : "s"} on ${serverName}`;
  return [heading, ...lines, `${env.frontendOrigin}/alerts`].join("\n");
};

/** The request body each kind of endpoint expects. */
export const webhookBody = (
  url: string,
  serverName: string,
  alerts: AlertLike[],
): unknown => {
  const text = alertText(serverName, alerts);
  switch (webhookFlavor(url)) {
    case "slack":
      return { text };
    case "discord":
      // Discord caps message content at 2000 characters.
      return { username: "Inframind", content: text.slice(0, 2000) };
    default:
      return { server: serverName, alerts, text };
  }
};

export type DeliveryResult =
  | { ok: true; status: number }
  | { ok: false; error: string };

const DELIVERY_TIMEOUT_MS = 5000;

/** Posts one message to one webhook. Never throws. */
export const deliver = async (
  webhook: Pick<Webhook, "url">,
  body: unknown,
): Promise<DeliveryResult> => {
  if (!isDeliverableUrl(webhook.url)) {
    return { ok: false, error: "This URL can't receive webhooks" };
  }
  try {
    const res = await fetch(webhook.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      redirect: "manual",
      signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
    });
    return res.ok
      ? { ok: true, status: res.status }
      : { ok: false, error: `The endpoint answered ${res.status}` };
  } catch (e) {
    const timedOut = e instanceof Error && e.name === "TimeoutError";
    return {
      ok: false,
      error: timedOut
        ? "The endpoint didn't answer within 5 seconds"
        : "The endpoint couldn't be reached",
    };
  }
};

/** What each alert type is called once it's over. */
const RECOVERY_LABEL: Record<string, string> = {
  cpu: "CPU usage is back to normal",
  memory: "Memory usage is back to normal",
  network: "Network usage is back to normal",
  disk: "Disk usage is back to normal",
  anomaly: "The metrics that were high together are back to normal",
  unusual: "Usage is back to what is normal for this server",
  offline: "The server is reporting again",
};

const duration = (ms: number) => {
  const minutes = Math.max(1, Math.round(ms / 60000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 24
    ? `${hours} h ${minutes % 60} min`
    : `${Math.floor(hours / 24)} d ${hours % 24} h`;
};

type ResolvedAlert = AlertLike & { type: string; createdAt: Date };

/** The recovery as plain text, one line per kind of alert that ended. */
export const recoveryText = (
  serverName: string,
  alerts: ResolvedAlert[],
  now: Date,
) => {
  const lines = [...new Set(alerts.map((a) => a.type))].map((type) => {
    const started = Math.min(
      ...alerts.filter((a) => a.type === type).map((a) => +a.createdAt),
    );
    const label = RECOVERY_LABEL[type] ?? `${type} is resolved`;
    return `✅ ${label} (after ${duration(+now - started)})`;
  });
  return [`Inframind: ${serverName} has recovered`, ...lines].join("\n");
};

/** Which event a new alert is, for the webhooks that chose their events. */
const eventOf = (alert: AlertLike): TWebhookEvent => {
  if (alert.type === OFFLINE_TYPE) return "offline";
  if (alert.type === UNUSUAL_ALERT_TYPE) return "unusual";
  return alert.severity === "CRITICAL" ? "critical" : "warning";
};

/**
 * Tells webhooks that alerts have ended: those that chose "recovered", and
 * only about alerts they were told of. The JSON keeps `alerts` empty, so an
 * endpoint that treats those as new problems isn't misled, and lists the ended
 * ones under `resolved`.
 */
export const dispatchRecoveryWebhooks = async (
  server: Pick<Server, "name" | "organizationId">,
  alerts: ResolvedAlert[],
  now: Date,
) => {
  await sendToWebhooks(
    server,
    alerts,
    (alert, events) =>
      events.includes("recovered") && events.includes(eventOf(alert)),
    (url, wanted) => {
      const text = recoveryText(server.name, wanted, now);
      switch (webhookFlavor(url)) {
        case "slack":
          return { text };
        case "discord":
          return { username: "Inframind", content: text.slice(0, 2000) };
        default:
          return {
            server: server.name,
            alerts: [],
            resolved: wanted.map(({ type, severity, message }) => ({
              type,
              severity,
              message,
            })),
            text,
          };
      }
    },
  );
};

/**
 * Tells the organisation's active webhooks about new alerts, each one only
 * about the events it chose. Slack and Discord URLs get a message in their own
 * format; any other URL gets JSON with the alerts and a `text` line. Delivery
 * is fire-and-forget: failures are logged, never thrown.
 */
export const dispatchAlertWebhooks = async (
  server: Pick<Server, "name" | "organizationId">,
  alerts: AlertLike[],
) => {
  await sendToWebhooks(
    server,
    alerts,
    (alert, events) => events.includes(eventOf(alert)),
    (url, wanted) => webhookBody(url, server.name, wanted),
  );
};

/** Posts to each active webhook about the alerts it wants, if any. */
const sendToWebhooks = async <T extends AlertLike>(
  server: Pick<Server, "organizationId">,
  alerts: T[],
  wants: (alert: T, events: TWebhookEvent[]) => boolean,
  bodyFor: (url: string, wanted: T[]) => unknown,
) => {
  if (alerts.length === 0) return;
  const webhooks = await prisma.webhook.findMany({
    where: { isActive: true, organizationId: server.organizationId },
  });

  for (const webhook of webhooks) {
    const events = webhookEvents(webhook.events);
    const wanted = alerts.filter((alert) => wants(alert, events));
    if (wanted.length === 0) continue;

    void deliver(webhook, bodyFor(webhook.url, wanted)).then((result) => {
      if (!result.ok) {
        console.error(`Webhook ${webhook.name} failed: ${result.error}`);
      }
    });
  }
};

/** A sample alert, so people can see a webhook works before a real one fires. */
export const sendTestMessage = (webhook: Pick<Webhook, "url">) =>
  deliver(
    webhook,
    webhookBody(webhook.url, "test-server", [
      {
        severity: "INFO",
        type: "test",
        message:
          "Test message from Inframind. If you can read this, alerts will arrive here.",
      },
    ]),
  );
