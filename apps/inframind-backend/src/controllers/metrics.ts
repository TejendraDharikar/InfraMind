import type { AppRouteImplementation } from '@ts-rest/express';
import type { inframindContract } from '@inframind/contract';
import prisma from '../db';
import { emit } from '../socket';
import { analyzeMetrics } from '../services/anomaly';
import { dispatchAlertWebhooks } from '../services/webhooks';
import { created, list, notFound, ok, serialize } from './helpers';

type C = typeof inframindContract;

export const getMetrics: AppRouteImplementation<C['getMetrics']> = async ({
  query,
}) => {
  const where = query.serverId ? { serverId: query.serverId } : {};
  const [metrics, total] = await Promise.all([
    prisma.metric.findMany({
      where,
      orderBy: { timestamp: 'desc' },
      take: query.limit,
      skip: query.offset,
    }),
    prisma.metric.count({ where }),
  ]);
  return list(metrics, { total, limit: query.limit, offset: query.offset });
};

export const getMetricById: AppRouteImplementation<
  C['getMetricById']
> = async ({ params }) => {
  const metric = await prisma.metric.findUnique({ where: { id: params.id } });
  return metric ? ok(metric) : notFound('Metric');
};

export const getLatestServerMetrics: AppRouteImplementation<
  C['getLatestServerMetrics']
> = async ({ params, query }) => {
  const metrics = await prisma.metric.findMany({
    where: { serverId: params.serverId },
    orderBy: { timestamp: 'desc' },
    take: query.limit,
  });
  metrics.reverse(); // oldest first, ready for charting
  const response = list(metrics);
  return { ...response, body: { ...response.body, count: metrics.length } };
};

/**
 * Records a metric, then runs anomaly detection on it: each anomaly becomes
 * an OPEN alert, active webhooks are notified, and a CRITICAL anomaly marks
 * the server DEGRADED.
 */
export const createMetric: AppRouteImplementation<C['createMetric']> = async ({
  body,
}) => {
  const server = await prisma.server.findUnique({
    where: { id: body.serverId },
  });
  if (!server) return notFound('Server');

  const metric = await prisma.metric.create({ data: body });

  const anomalies = analyzeMetrics({ ...body, serverName: server.name });
  const alerts = [];
  for (const anomaly of anomalies) {
    const alert = await prisma.alert.create({
      data: { serverId: server.id, ...anomaly, status: 'OPEN' },
    });
    alerts.push(alert);
    emit('new_alert', serialize(alert));
  }

  if (alerts.length > 0) {
    dispatchAlertWebhooks(server.name, alerts).catch((e: Error) =>
      console.error('Webhook dispatch failed:', e.message),
    );
  }

  if (anomalies.some((a) => a.severity === 'CRITICAL')) {
    const updated = await prisma.server.update({
      where: { id: server.id },
      data: { status: 'DEGRADED' },
    });
    emit('server_updated', serialize(updated));
  }

  emit('new_metric', serialize(metric));
  return created({ ...metric, alerts });
};
