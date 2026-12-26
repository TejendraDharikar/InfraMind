import type { TAlertLimits } from "@inframind/contract";
import prisma from "../db";
import type { AnomalyAlert } from "./anomaly";

/**
 * Learns what is normal for each server from its own readings, to notice
 * usage that is far above it while still below the alert limits.
 */

/** The alert type raised for unusual usage. */
export const UNUSUAL_ALERT_TYPE = "unusual";

const HOUR_MS = 60 * 60 * 1000;
const LEARN_FROM_DAYS = 14;
/** Nothing is called unusual before a server has reported for this long. */
const LEARN_AT_LEAST_MS = 3 * 24 * HOUR_MS;
/** How long a baseline is used before it is worked out again. */
const REFRESH_EVERY_MS = 6 * HOUR_MS;
/** Usage must be this far above normal, in percentage points. */
const MARGIN = 15;

const METRICS = [
  { type: "cpu", key: "cpuUsage", label: "CPU usage" },
  { type: "memory", key: "memoryUsage", label: "Memory usage" },
  { type: "network", key: "networkUsage", label: "Network usage" },
  { type: "disk", key: "diskUsage", label: "Disk usage" },
] as const;

type Usage = Record<(typeof METRICS)[number]["key"], number>;

/**
 * The highest normal usage of each metric: the level it stays below 99.5% of
 * the time. A nightly backup is part of what is normal, since it takes more
 * than that. Null while there is too little to learn from.
 */
export type Baseline = Usage | null;

const baselines = new Map<string, { baseline: Baseline; until: number }>();
const learning = new Set<string>();

/** Forgets what was learned, as a restart does. */
export const forgetBaselines = () => baselines.clear();

export const learnBaseline = async (
  serverId: string,
  now = Date.now(),
): Promise<Baseline> => {
  const from = new Date(now - LEARN_FROM_DAYS * 24 * HOUR_MS).toISOString();
  const [row] = await prisma.$queryRaw<(Usage & { first: Date | null })[]>`
    SELECT min("timestamp") AS first,
      percentile_cont(0.995) WITHIN GROUP (ORDER BY "cpuUsage") AS "cpuUsage",
      percentile_cont(0.995) WITHIN GROUP (ORDER BY "memoryUsage") AS "memoryUsage",
      percentile_cont(0.995) WITHIN GROUP (ORDER BY "networkUsage") AS "networkUsage",
      percentile_cont(0.995) WITHIN GROUP (ORDER BY "diskUsage") AS "diskUsage"
    FROM "Metric"
    WHERE "serverId" = ${serverId}
      AND "timestamp" >= (${from}::timestamptz AT TIME ZONE 'UTC')`;
  if (!row?.first || now - row.first.getTime() < LEARN_AT_LEAST_MS) return null;
  const { cpuUsage, memoryUsage, networkUsage, diskUsage } = row;
  return { cpuUsage, memoryUsage, networkUsage, diskUsage };
};

/**
 * What is known about a server right now. Learning happens in the background,
 * so a reading never waits for it; until then the answer is null.
 */
export const baselineOf = (serverId: string, now = Date.now()): Baseline => {
  const known = baselines.get(serverId);
  if ((!known || now >= known.until) && !learning.has(serverId)) {
    learning.add(serverId);
    learnBaseline(serverId, now)
      .then((baseline) =>
        baselines.set(serverId, { baseline, until: now + REFRESH_EVERY_MS }),
      )
      .catch((e: Error) =>
        console.error("Learning a server's normal usage failed:", e.message),
      )
      .finally(() => learning.delete(serverId));
  }
  return known?.baseline ?? null;
};

/**
 * One WARNING for all metrics far above what is normal for this server, except
 * those whose alerts are switched off. `covered` is true when all of them are
 * over their warning limits: those have alerts of their own, so this one
 * needn't be raised, but it isn't over either.
 */
export const findUnusual = (
  usage: Usage,
  baseline: Baseline,
  limits: TAlertLimits,
  serverName: string,
): { anomalies: AnomalyAlert[]; covered: boolean } => {
  const unusual = baseline
    ? METRICS.filter(
        ({ type, key }) =>
          limits[type] !== null && usage[key] >= baseline[key] + MARGIN,
      )
    : [];
  if (!baseline || unusual.length === 0)
    return { anomalies: [], covered: false };

  const uncovered = unusual.filter(
    ({ type, key }) => usage[key] < (limits[type]?.warning ?? 0),
  );
  const parts = (uncovered.length > 0 ? uncovered : unusual).map(
    ({ key, label }) =>
      `${label} at ${usage[key].toFixed(1)}%, normally below ${Math.ceil(baseline[key])}%`,
  );
  return {
    anomalies: [
      {
        type: UNUSUAL_ALERT_TYPE,
        message: `📊 Unusual for ${serverName}: ${parts.join("; ")}.`,
        severity: "WARNING",
      },
    ],
    covered: uncovered.length === 0,
  };
};
