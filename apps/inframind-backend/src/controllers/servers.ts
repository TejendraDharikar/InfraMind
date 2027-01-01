import type { AppRouteImplementation } from "@ts-rest/express";
import { Prisma } from "@prisma/client";
import type { inframindContract } from "@inframind/contract";
import prisma from "../db";
import { currentMember } from "../middleware/auth";
import { alertLimitsOf } from "../services/alert-limits";
import { generateAgentKey } from "../services/agent-keys";
import { forgetAgentServers } from "../services/agent-servers";
import { watchServer, withLastSeen } from "../services/heartbeat";
import { latestMetrics } from "../services/metrics";
import { emit } from "../socket";
import { created, list, notFound, ok, serialize } from "./helpers";

type C = typeof inframindContract;

/** True when the server exists in the organisation. */
const ownsServer = async (organizationId: string, id: string) =>
  (await prisma.server.count({ where: { id, organizationId } })) > 0;

/** True when `projectId` is unset, cleared, or a project of the organisation. */
const ownsProject = async (
  organizationId: string,
  projectId: string | null | undefined,
) =>
  !projectId ||
  (await prisma.project.count({ where: { id: projectId, organizationId } })) >
    0;

/** Brings what is kept in memory about a server in line with its new row. */
const serverChanged = (server: Parameters<typeof watchServer>[0]) => {
  forgetAgentServers();
  watchServer(server);
};

export const getServers: AppRouteImplementation<C["getServers"]> = async ({
  req,
  query,
}) => {
  const { organizationId } = currentMember(req);
  const where = {
    organizationId,
    ...(query.status && { status: query.status }),
  };
  const [servers, total] = await Promise.all([
    prisma.server.findMany({
      where,
      orderBy: { name: "asc" },
      take: query.limit,
      skip: query.offset,
    }),
    prisma.server.count({ where }),
  ]);
  const latest = await latestMetrics(servers.map((server) => server.id));
  const withMetrics = servers.map((server) => {
    const metric = latest.get(server.id);
    return { ...withLastSeen(server), metrics: metric ? [metric] : [] };
  });
  return list(withMetrics, {
    total,
    limit: query.limit,
    offset: query.offset,
  });
};

export const getServerById: AppRouteImplementation<
  C["getServerById"]
> = async ({ req, params }) => {
  const { organizationId } = currentMember(req);
  const server = await prisma.server.findFirst({
    where: { id: params.id, organizationId },
    include: {
      metrics: { orderBy: { timestamp: "desc" }, take: 10 },
      alerts: { orderBy: { createdAt: "desc" }, take: 5 },
    },
  });
  return server ? ok(withLastSeen(server)) : notFound("Server");
};

export const createServer: AppRouteImplementation<C["createServer"]> = async ({
  req,
  body,
}) => {
  const { user, organizationId } = currentMember(req);
  if (!(await ownsProject(organizationId, body.projectId))) {
    return notFound("Project");
  }
  return created(
    await prisma.server.create({
      data: { ...body, organizationId, userId: user.id },
    }),
  );
};

export const updateServer: AppRouteImplementation<C["updateServer"]> = async ({
  req,
  params,
  body,
}) => {
  const { organizationId } = currentMember(req);
  if (!(await ownsServer(organizationId, params.id))) return notFound("Server");
  if (!(await ownsProject(organizationId, body.projectId))) {
    return notFound("Project");
  }
  const server = await prisma.server.update({
    where: { id: params.id },
    data: body,
  });
  serverChanged(server);
  emit(organizationId, "server_updated", serialize(server));
  return ok(server);
};

export const deleteServer: AppRouteImplementation<C["deleteServer"]> = async ({
  req,
  params,
}) => {
  const { organizationId } = currentMember(req);
  if (!(await ownsServer(organizationId, params.id))) return notFound("Server");
  const server = await prisma.server.delete({ where: { id: params.id } });
  forgetAgentServers();
  emit(organizationId, "server_deleted", params.id);
  return ok(server);
};

const alertLimitsBody = (stored: unknown) => ({
  limits: alertLimitsOf(stored),
  isDefault: stored === null,
});

export const getAlertLimits: AppRouteImplementation<
  C["getAlertLimits"]
> = async ({ req, params }) => {
  const { organizationId } = currentMember(req);
  const server = await prisma.server.findFirst({
    where: { id: params.id, organizationId },
    select: { alertLimits: true },
  });
  return server ? ok(alertLimitsBody(server.alertLimits)) : notFound("Server");
};

/**
 * Applies from the agent's next reading. An open alert that the new limits no
 * longer call for is resolved like any other, after five normal minutes.
 */
export const updateAlertLimits: AppRouteImplementation<
  C["updateAlertLimits"]
> = async ({ req, params, body }) => {
  const { organizationId } = currentMember(req);
  if (!(await ownsServer(organizationId, params.id))) return notFound("Server");
  const server = await prisma.server.update({
    where: { id: params.id },
    data: { alertLimits: body.limits ?? Prisma.DbNull },
    select: { alertLimits: true },
  });
  forgetAgentServers();
  return ok(alertLimitsBody(server.alertLimits));
};

/** A new key replaces the old one at once: the old agent stops being accepted. */
export const createAgentKey: AppRouteImplementation<
  C["createAgentKey"]
> = async ({ req, params }) => {
  const { organizationId } = currentMember(req);
  if (!(await ownsServer(organizationId, params.id))) return notFound("Server");
  const { key, prefix, hash } = generateAgentKey();
  const server = await prisma.server.update({
    where: { id: params.id },
    data: { agentKeyHash: hash, agentKeyPrefix: prefix },
  });
  serverChanged(server);
  emit(organizationId, "server_updated", serialize(server));
  return created({ key, prefix, server });
};

export const revokeAgentKey: AppRouteImplementation<
  C["revokeAgentKey"]
> = async ({ req, params }) => {
  const { organizationId } = currentMember(req);
  if (!(await ownsServer(organizationId, params.id))) return notFound("Server");
  const server = await prisma.server.update({
    where: { id: params.id },
    data: { agentKeyHash: null, agentKeyPrefix: null },
  });
  serverChanged(server);
  emit(organizationId, "server_updated", serialize(server));
  return ok(server);
};
