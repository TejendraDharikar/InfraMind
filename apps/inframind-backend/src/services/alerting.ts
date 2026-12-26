import type { Server } from "@prisma/client";
import prisma from "../db";
import { emit } from "../socket";
import { serialize } from "../controllers/helpers";
import type { AnomalyAlert } from "./anomaly";
import { UNUSUAL_ALERT_TYPE } from "./baseline";
import { dispatchRecoveryWebhooks } from "./webhooks";

/**
 * Readings a minute apart never arrive exactly a minute apart. Without some
 * slack, one that is a moment early would cost a whole extra minute.
 */
const SLACK_MS = 5 * 1000;
/** A metric must stay over its threshold this long before it raises an alert. */
export const RAISE_AFTER_MS = 60 * 1000 - SLACK_MS;
/** Usage that is only unusual for the server has to last longer. */
export const RAISE_UNUSUAL_AFTER_MS = 10 * 60 * 1000 - SLACK_MS;
/** And stay below it this long before its alerts are resolved. */
export const RESOLVE_AFTER_MS = 5 * 60 * 1000 - SLACK_MS;

/** The alert types raised from readings (see anomaly.ts and baseline.ts). */
const METRIC_TYPES = [
  "cpu",
  "memory",
  "network",
  "disk",
  "anomaly",
  UNUSUAL_ALERT_TYPE,
];

/** How long one metric of one server has been in its current state, in ms. */
interface Track {
  elevatedSince: number | null;
  criticalSince: number | null;
  normalSince: number | null;
  /** True once its alerts are known to be resolved, so nothing is left to do. */
  settled: boolean;
}

/** By server id, then alert type. A restart starts the waiting times again. */
const tracks = new Map<string, Map<string, Track>>();

/** Forgets every server's state, as a restart does. */
export const forgetTracks = () => tracks.clear();

const trackOf = (serverId: string, type: string): Track => {
  let byType = tracks.get(serverId);
  if (!byType) tracks.set(serverId, (byType = new Map()));
  let track = byType.get(type);
  if (!track) {
    // Not settled: an alert may be open from before a restart.
    track = {
      elevatedSince: null,
      criticalSince: null,
      normalSince: null,
      settled: false,
    };
    byType.set(type, track);
  }
  return track;
};

const lasted = (since: number | null, now: number, atLeast: number) =>
  since !== null && now - since >= atLeast;

/**
 * Takes in what one agent reading looks like, and says which anomalies have
 * lasted long enough to raise and which types are back to normal. A short
 * spike does neither. Call `settle` once recovered types are dealt with;
 * until then they are reported again on every reading.
 */
export const trackReading = (
  serverId: string,
  anomalies: AnomalyAlert[],
  now: number,
) => {
  const raise: AnomalyAlert[] = [];
  const recovered: string[] = [];

  for (const type of METRIC_TYPES) {
    const track = trackOf(serverId, type);
    const anomaly = anomalies.find((a) => a.type === type);
    if (!anomaly) {
      track.elevatedSince = null;
      track.criticalSince = null;
      track.normalSince ??= now;
      if (!track.settled && lasted(track.normalSince, now, RESOLVE_AFTER_MS)) {
        recovered.push(type);
      }
      continue;
    }

    const critical = anomaly.severity === "CRITICAL";
    track.normalSince = null;
    track.settled = false;
    track.elevatedSince ??= now;
    track.criticalSince = critical ? (track.criticalSince ?? now) : null;
    const since = critical ? track.criticalSince : track.elevatedSince;
    const atLeast =
      type === UNUSUAL_ALERT_TYPE ? RAISE_UNUSUAL_AFTER_MS : RAISE_AFTER_MS;
    if (lasted(since, now, atLeast)) raise.push(anomaly);
  }
  return { raise, recovered };
};

/** Marks recovered types as dealt with. */
export const settle = (serverId: string, types: string[]) => {
  for (const type of types) {
    const track = trackOf(serverId, type);
    if (track.normalSince !== null) track.settled = true;
  }
};

/**
 * Resolves a server's unresolved alerts of the given types because the cause
 * is gone, and tells browsers and webhooks.
 */
export const resolveAlerts = async (
  server: Pick<Server, "id" | "name" | "organizationId">,
  types: string[],
  now: Date,
) => {
  const alerts = await prisma.alert.findMany({
    where: {
      serverId: server.id,
      type: { in: types },
      status: { not: "RESOLVED" },
    },
    include: { server: true },
  });
  if (alerts.length === 0) return;

  const resolution = { status: "RESOLVED" as const, resolvedAt: now };
  await prisma.alert.updateMany({
    where: { id: { in: alerts.map((alert) => alert.id) } },
    data: resolution,
  });
  for (const alert of alerts) {
    emit(
      server.organizationId,
      "alert_updated",
      serialize({ ...alert, ...resolution }),
    );
  }
  dispatchRecoveryWebhooks(server, alerts, now).catch((e: Error) =>
    console.error("Webhook dispatch failed:", e.message),
  );
};
