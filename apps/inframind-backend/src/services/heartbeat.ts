import type { Server } from "@prisma/client";
import prisma from "../db";
import { emit } from "../socket";
import { serialize } from "../controllers/helpers";
import { forgetAgentServers } from "./agent-servers";
import { dispatchAlertWebhooks } from "./webhooks";

/** Alert type raised when an agent stops reporting. */
export const OFFLINE_ALERT_TYPE = "offline";

/**
 * `lastSeenAt` is stored at most this often per server. In between, the exact
 * time is kept in memory, which is what offline detection goes by.
 */
const STORE_EVERY_MS = 60 * 1000;

interface Report {
  /** When the agent last reported, in ms; the latest it can be if not exact. */
  seenAt: number;
  /** The `lastSeenAt` in the database, in ms. */
  storedAt: number;
  /** False when only the stored time is known (e.g. after a restart). */
  exact: boolean;
}

/** The last report of every server being watched for silence, by server id. */
const reports = new Map<string, Report>();

/** Forgets every report, as a restart does. */
export const forgetReports = () => reports.clear();

/**
 * Starts or stops watching a server from its database row. Call after
 * changing a server, so one set back to ONLINE is watched again.
 */
export const watchServer = (
  server: Pick<Server, "id" | "status" | "agentKeyPrefix" | "lastSeenAt">,
) => {
  if (
    !server.agentKeyPrefix ||
    !server.lastSeenAt ||
    server.status === "OFFLINE"
  ) {
    reports.delete(server.id);
  } else if (!reports.has(server.id)) {
    const storedAt = server.lastSeenAt.getTime();
    // It may have reported again without that being stored.
    reports.set(server.id, {
      seenAt: storedAt + STORE_EVERY_MS,
      storedAt,
      exact: false,
    });
  }
};

/** The server with its exact `lastSeenAt`, when newer than the stored one. */
export const withLastSeen = <T extends Pick<Server, "id" | "lastSeenAt">>(
  server: T,
): T => {
  const report = reports.get(server.id);
  return report?.exact && report.seenAt > (server.lastSeenAt?.getTime() ?? 0)
    ? { ...server, lastSeenAt: new Date(report.seenAt) }
    : server;
};

/**
 * Records that a server's agent reported. A server that was OFFLINE comes
 * back ONLINE and its open "offline" alerts are resolved.
 */
export const markSeen = async (
  server: Pick<Server, "id" | "status" | "organizationId">,
  now = new Date(),
) => {
  const seenAt = now.getTime();
  const storedAt = reports.get(server.id)?.storedAt ?? 0;
  reports.set(server.id, { seenAt, storedAt, exact: true });

  const recovered = server.status === "OFFLINE";
  if (!recovered && seenAt - storedAt < STORE_EVERY_MS) return;

  if (recovered) {
    const updated = await prisma.server.update({
      where: { id: server.id },
      data: { lastSeenAt: now, status: "ONLINE" },
    });
    forgetAgentServers();
    await prisma.alert.updateMany({
      where: {
        serverId: server.id,
        type: OFFLINE_ALERT_TYPE,
        status: { not: "RESOLVED" },
      },
      data: { status: "RESOLVED", resolvedAt: now },
    });
    emit(server.organizationId, "server_updated", serialize(updated));
  } else {
    // `select`, so the whole row isn't sent back.
    await prisma.server.update({
      where: { id: server.id },
      data: { lastSeenAt: now },
      select: { id: true },
    });
  }
  const latest = reports.get(server.id);
  if (latest) reports.set(server.id, { ...latest, storedAt: seenAt });
};

/**
 * Marks servers OFFLINE when their agent has been silent for longer than
 * `afterSeconds`, raising one CRITICAL alert each. Only servers with an agent
 * key that has reported at least once are watched, so servers managed by
 * hand are never marked offline. The database is only asked when a server
 * has gone silent.
 */
export const markSilentServersOffline = async (
  afterSeconds: number,
  now = new Date(),
) => {
  const cutoff = now.getTime() - afterSeconds * 1000;
  const isSilent = (id: string) => {
    const report = reports.get(id);
    return report !== undefined && report.seenAt < cutoff;
  };
  const silentIds = [...reports.keys()].filter(isSilent);
  if (silentIds.length === 0) return 0;

  const servers = await prisma.server.findMany({
    where: {
      id: { in: silentIds },
      agentKeyPrefix: { not: null },
      status: { not: "OFFLINE" },
    },
  });
  // Deleted, no longer has a key, or already OFFLINE: nothing to watch.
  const foundIds = new Set(servers.map((server) => server.id));
  for (const id of silentIds) {
    if (!foundIds.has(id) && isSilent(id)) reports.delete(id);
  }

  let marked = 0;
  for (const server of servers) {
    const report = reports.get(server.id);
    if (!report || !isSilent(server.id)) continue; // reported just now
    if (server.lastSeenAt && server.lastSeenAt.getTime() >= cutoff) {
      // Another instance of the backend heard from it.
      reports.delete(server.id);
      watchServer(server);
      continue;
    }

    const updated = await prisma.server.update({
      where: { id: server.id },
      data: {
        status: "OFFLINE",
        ...(report.exact && { lastSeenAt: new Date(report.seenAt) }),
      },
    });
    forgetAgentServers();
    if (reports.get(server.id) === report) reports.delete(server.id);
    marked += 1;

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
  return marked;
};

/** Watches every server whose agent was reporting before a restart. */
export const resumeWatching = async () => {
  const servers = await prisma.server.findMany({
    where: {
      agentKeyPrefix: { not: null },
      status: { not: "OFFLINE" },
      lastSeenAt: { not: null },
    },
    select: { id: true, status: true, agentKeyPrefix: true, lastSeenAt: true },
  });
  servers.forEach(watchServer);
};

/** Checks for silent agents every `everySeconds` until the process exits. */
export const startOfflineMonitor = (
  afterSeconds: number,
  everySeconds = 30,
) => {
  let resumed = false;
  const check = async () => {
    if (!resumed) {
      await resumeWatching(); // tried again on the next check if it fails
      resumed = true;
    }
    await markSilentServersOffline(afterSeconds);
  };
  const timer = setInterval(() => {
    check().catch((e: Error) =>
      console.error("Offline check failed:", e.message),
    );
  }, everySeconds * 1000);
  timer.unref();
  return timer;
};
