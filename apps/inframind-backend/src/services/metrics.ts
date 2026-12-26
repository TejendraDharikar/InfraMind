import type { Alert, Metric, Server } from "@prisma/client";
import type { TAgentMetricBodySchema } from "@inframind/contract";
import prisma from "../db";
import { emit } from "../socket";
import { serialize } from "../controllers/helpers";
import { analyzeMetrics, type AnomalyAlert } from "./anomaly";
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

/**
 * Stores a reading and runs anomaly detection on it: each new anomaly becomes
 * an OPEN alert, active webhooks are notified, and a CRITICAL anomaly marks
 * the server DEGRADED. Everything is pushed to browsers over Socket.io.
 */
export const recordMetric = async (
  server: Pick<Server, "id" | "name" | "organizationId">,
  readings: Readings,
) => {
  const metric = await prisma.metric.create({
    data: { ...readings, serverId: server.id },
  });

  const found = analyzeMetrics({ ...readings, serverName: server.name });
  // Most readings are normal and need no look at the existing alerts.
  const anomalies =
    found.length === 0
      ? []
      : newAnomalies(
          found,
          await prisma.alert.findMany({
            where: { serverId: server.id, status: { not: "RESOLVED" } },
            select: { type: true, severity: true },
          }),
        );

  const alerts: Alert[] = [];
  for (const anomaly of anomalies) {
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

  if (anomalies.some((a) => a.severity === "CRITICAL")) {
    const updated = await prisma.server.update({
      where: { id: server.id },
      data: { status: "DEGRADED" },
    });
    emit(server.organizationId, "server_updated", serialize(updated));
  }

  emit(server.organizationId, "new_metric", serialize(metric));
  return { ...metric, alerts };
};
