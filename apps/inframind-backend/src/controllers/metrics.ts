import type { AppRouteImplementation } from "@ts-rest/express";
import type { inframindContract } from "@inframind/contract";
import prisma from "../db";
import { currentMember } from "../middleware/auth";
import { recordMetric } from "../services/metrics";
import { created, list, notFound, ok } from "./helpers";

type C = typeof inframindContract;

export const getMetrics: AppRouteImplementation<C["getMetrics"]> = async ({
  req,
  query,
}) => {
  const { organizationId } = currentMember(req);
  // Metrics belong to an organisation through their server.
  const where = {
    server: { organizationId },
    ...(query.serverId && { serverId: query.serverId }),
  };
  const [metrics, total] = await Promise.all([
    prisma.metric.findMany({
      where,
      orderBy: { timestamp: "desc" },
      take: query.limit,
      skip: query.offset,
    }),
    prisma.metric.count({ where }),
  ]);
  return list(metrics, { total, limit: query.limit, offset: query.offset });
};

export const getMetricById: AppRouteImplementation<
  C["getMetricById"]
> = async ({ req, params }) => {
  const { organizationId } = currentMember(req);
  const metric = await prisma.metric.findFirst({
    where: { id: params.id, server: { organizationId } },
  });
  return metric ? ok(metric) : notFound("Metric");
};

export const getLatestServerMetrics: AppRouteImplementation<
  C["getLatestServerMetrics"]
> = async ({ req, params, query }) => {
  const { organizationId } = currentMember(req);
  const metrics = await prisma.metric.findMany({
    where: { serverId: params.serverId, server: { organizationId } },
    orderBy: { timestamp: "desc" },
    take: query.limit,
  });
  metrics.reverse(); // oldest first, ready for charting
  const response = list(metrics);
  return { ...response, body: { ...response.body, count: metrics.length } };
};

/** Records a metric sent by a signed-in user (agents use /agent/metrics). */
export const createMetric: AppRouteImplementation<C["createMetric"]> = async ({
  req,
  body,
}) => {
  const { organizationId } = currentMember(req);
  const { serverId, ...readings } = body;
  const server = await prisma.server.findFirst({
    where: { id: serverId, organizationId },
  });
  if (!server) return notFound("Server");
  return created(await recordMetric(server, readings));
};
