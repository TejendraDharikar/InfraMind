import type { Server } from "@prisma/client";
import prisma from "../db";
import { emit } from "../socket";
import { serialize } from "../controllers/helpers";
import { dispatchAlertWebhooks } from "./webhooks";

/** Alert type raised when an agent stops reporting. */
export const OFFLINE_ALERT_TYPE = "offline";

/**
 * Records that a server's agent reported. A server that was OFFLINE comes
 * back ONLINE and its open "offline" alerts are resolved.
 */
export const markSeen = async (
  server: Pick<Server, "id" | "status" | "organizationId">,
  now = new Date(),
) => {
  const recovered = server.status === "OFFLINE";
  const updated = await prisma.server.update({
    where: { id: server.id },
    data: { lastSeenAt: now, ...(recovered && { status: "ONLINE" }) },
  });
  if (recovered) {
    await prisma.alert.updateMany({
      where: {
        serverId: server.id,
        type: OFFLINE_ALERT_TYPE,
        status: { not: "RESOLVED" },
      },
      data: { status: "RESOLVED", resolvedAt: now },
    });
    emit(server.organizationId, "server_updated", serialize(updated));
  }
  return updated;
};

/**
 * Marks servers OFFLINE when their agent has been silent for longer than
 * `afterSeconds`, raising one CRITICAL alert each. Only servers with an agent
 * key that has reported at least once are watched, so servers managed by
 * hand are never marked offline.
 */
export const markSilentServersOffline = async (
  afterSeconds: number,
  now = new Date(),
) => {
  const silent = await prisma.server.findMany({
    where: {
      agentKeyPrefix: { not: null },
      status: { not: "OFFLINE" },
      lastSeenAt: { lt: new Date(now.getTime() - afterSeconds * 1000) },
    },
  });

  for (const server of silent) {
    const updated = await prisma.server.update({
      where: { id: server.id },
      data: { status: "OFFLINE" },
    });
    const alert = await prisma.alert.create({
      data: {
        serverId: server.id,
        type: OFFLINE_ALERT_TYPE,
        severity: "CRITICAL",
        status: "OPEN",
        message: `🔴 ${server.name} has not reported for over ${afterSeconds} seconds. Check that the host is up and its agent is running.`,
      },
    });
    emit(server.organizationId, "server_updated", serialize(updated));
    emit(server.organizationId, "new_alert", serialize(alert));
    dispatchAlertWebhooks(server, [alert]).catch((e: Error) =>
      console.error("Webhook dispatch failed:", e.message),
    );
  }
  return silent.length;
};

/** Checks for silent agents every `everySeconds` until the process exits. */
export const startOfflineMonitor = (
  afterSeconds: number,
  everySeconds = 30,
) => {
  const timer = setInterval(() => {
    markSilentServersOffline(afterSeconds).catch((e: Error) =>
      console.error("Offline check failed:", e.message),
    );
  }, everySeconds * 1000);
  timer.unref();
  return timer;
};
