import type { Alert, Metric, Server } from "@prisma/client";
import {
  METRIC_HISTORY_RANGES,
  type TAgentMetricBodySchema,
  type TMetricHistoryRange,
} from "@inframind/contract";
import prisma from "../db";
import { emit } from "../socket";
import { serialize } from "../controllers/helpers";
import { alertLimitsOf } from "./alert-limits";
import { forgetAgentServers } from "./agent-servers";
import { resolveAlerts, settle, trackReading } from "./alerting";
import { analyzeMetrics, type AnomalyAlert } from "./anomaly";
import { baselineOf, findUnusual, UNUSUAL_ALERT_TYPE } from "./baseline";
import { dispatchAlertWebhooks } from "./webhooks";

type Readings = TAgentMetricBodySchema;

/**
 * Drops anomalies that are already covered by an unresolved alert of the
 * same type, so a server that stays busy raises one alert, not one per
 * reading. An escalation (WARNING → CRITICAL) still raises a new alert.
 */
export const newAnomalies = (
  anomalies: AnomalyAlert[],
  unresolved: Pick<Alert, "type" | "severity">[],
) =>
  anomalies.filter(
    (anomaly) =>
      !unresolved.some(
        (alert) =>
          alert.type === anomaly.type &&
          (alert.severity === "CRITICAL" || anomaly.severity !== "CRITICAL"),
      ),
  );

/**
 * The newest reading of each server, by server id. Prisma's nested `take: 1`
 * can't be used for a list of servers: it loads every reading they ever sent
 * and drops all but one per server.
 */
export const latestMetrics = async (serverIds: string[]) => {
  if (serverIds.length === 0) return new Map<string, Metric>();
  const metrics = await prisma.$queryRaw<Metric[]>`
    SELECT latest.*
    FROM unnest(${serverIds}::text[]) AS wanted(id)
    CROSS JOIN LATERAL (
      SELECT * FROM "Metric"
      WHERE "serverId" = wanted.id
      ORDER BY "timestamp" DESC
      LIMIT 1
    ) AS latest`;
  return new Map(metrics.map((metric) => [metric.serverId, metric]));
};

type HistoryRow = { step: Date } & Record<
  | "cpuAvg"
  | "memoryAvg"
  | "networkAvg"
  | "diskAvg"
  | "cpuMax"
  | "memoryMax"
  | "networkMax"
  | "diskMax",
  number
>;

/**
 * A server's average and peak usage per step over a range. Grouped by the
 * database, so a month of readings comes back as at most about 90 rows.
 */
export const metricHistory = async (
  serverId: string,
  range: TMetricHistoryRange,
  now = Date.now(),
) => {
  const { seconds, stepSeconds } = METRIC_HISTORY_RANGES[range];
  // Starts on a step, so the first one isn't cut in half.
  const stepMs = stepSeconds * 1000;
  const from = new Date(Math.floor((now - seconds * 1000) / stepMs) * stepMs);
  // "timestamp" has no time zone and holds UTC. Both sides are converted
  // explicitly, so the database session's own time zone doesn't matter.
  const rows = await prisma.$queryRaw<HistoryRow[]>`
    SELECT date_bin(${stepSeconds}::int * interval '1 second', "timestamp", timestamp '1970-01-01') AS step,
      avg("cpuUsage") AS "cpuAvg", max("cpuUsage") AS "cpuMax",
      avg("memoryUsage") AS "memoryAvg", max("memoryUsage") AS "memoryMax",
      avg("networkUsage") AS "networkAvg", max("networkUsage") AS "networkMax",
      avg("diskUsage") AS "diskAvg", max("diskUsage") AS "diskMax"
    FROM "Metric"
    WHERE "serverId" = ${serverId}
      AND "timestamp" >= (${from.toISOString()}::timestamptz AT TIME ZONE 'UTC')
    GROUP BY step
    ORDER BY step`;
  return {
    range,
    stepSeconds,
    points: rows.map((row) => ({
      timestamp: row.step,
      average: {
        cpuUsage: row.cpuAvg,
        memoryUsage: row.memoryAvg,
        networkUsage: row.networkAvg,
        diskUsage: row.diskAvg,
      },
      peak: {
        cpuUsage: row.cpuMax,
        memoryUsage: row.memoryMax,
        networkUsage: row.networkMax,
        diskUsage: row.diskMax,
      },
    })),
  };
};

type MetricServer = Pick<
  Server,
  "id" | "name" | "status" | "organizationId" | "alertLimits"
>;

const anomaliesIn = (server: MetricServer, readings: Readings) =>
  analyzeMetrics(
    { ...readings, serverName: server.name },
    alertLimitsOf(server.alertLimits),
  );

const saveReading = (server: MetricServer, readings: Readings) =>
  prisma.metric.create({ data: { ...readings, serverId: server.id } });

const setStatus = async (
  server: MetricServer,
  status: "ONLINE" | "DEGRADED",
) => {
  const updated = await prisma.server.update({
    where: { id: server.id },
    data: { status },
  });
  forgetAgentServers();
  emit(server.organizationId, "server_updated", serialize(updated));
};

/**
 * Creates an OPEN alert for each anomaly that no unresolved alert covers yet,
 * and notifies browsers and webhooks.
 */
const raiseAlerts = async (server: MetricServer, anomalies: AnomalyAlert[]) => {
  // Most readings are normal and need no look at the existing alerts.
  if (anomalies.length === 0) return [];
  const unresolved = await prisma.alert.findMany({
    where: { serverId: server.id, status: { not: "RESOLVED" } },
    select: { type: true, severity: true },
  });

  const alerts: Alert[] = [];
  for (const anomaly of newAnomalies(anomalies, unresolved)) {
    const alert = await prisma.alert.create({
      data: { serverId: server.id, ...anomaly, status: "OPEN" },
    });
    alerts.push(alert);
    emit(server.organizationId, "new_alert", serialize(alert));
  }
  if (alerts.length > 0) {
    dispatchAlertWebhooks(server, alerts).catch((e: Error) =>
      console.error("Webhook dispatch failed:", e.message),
    );
  }
  return alerts;
};

const isCritical = (alert: { severity: string }) =>
  alert.severity === "CRITICAL";

/**
 * Stores a reading sent by a signed-in user. A one-off reading is all there
 * is to go by, so anomalies raise alerts at once, and a new CRITICAL one marks
 * the server DEGRADED.
 */
export const recordMetric = async (
  server: MetricServer,
  readings: Readings,
) => {
  const metric = await saveReading(server, readings);
  const alerts = await raiseAlerts(server, anomaliesIn(server, readings));
  if (alerts.some(isCritical)) await setStatus(server, "DEGRADED");
  emit(server.organizationId, "new_metric", serialize(metric));
  return { ...metric, alerts };
};

/**
 * Stores a reading from an agent. Agents report all the time, so a metric has
 * to stay high for a minute before it raises an alert, and its alerts are
 * resolved after five normal minutes (see alerting.ts). The server is DEGRADED
 * while a CRITICAL anomaly lasts, and ONLINE again after the last one ends.
 * Usage far above what is normal for the server raises a warning too, after
 * ten minutes (see baseline.ts).
 */
export const recordAgentMetric = async (
  server: MetricServer,
  readings: Readings,
  now = new Date(),
) => {
  const metric = await saveReading(server, readings);
  const unusual = findUnusual(
    readings,
    baselineOf(server.id, now.getTime()),
    alertLimitsOf(server.alertLimits),
    server.name,
  );
  const { raise: lasting, recovered } = trackReading(
    server.id,
    [...anomaliesIn(server, readings), ...unusual.anomalies],
    now.getTime(),
  );
  const raise = unusual.covered
    ? lasting.filter((anomaly) => anomaly.type !== UNUSUAL_ALERT_TYPE)
    : lasting;

  const alerts = await raiseAlerts(server, raise);
  if (raise.some(isCritical) && server.status !== "DEGRADED") {
    await setStatus(server, "DEGRADED");
  }

  if (recovered.length > 0) {
    await resolveAlerts(server, recovered, now);
    if (server.status === "DEGRADED" && !raise.some(isCritical)) {
      const critical = await prisma.alert.count({
        where: {
          serverId: server.id,
          severity: "CRITICAL",
          status: { not: "RESOLVED" },
        },
      });
      if (critical === 0) await setStatus(server, "ONLINE");
    }
    settle(server.id, recovered);
  }

  emit(server.organizationId, "new_metric", serialize(metric));
  return { ...metric, alerts };
};
