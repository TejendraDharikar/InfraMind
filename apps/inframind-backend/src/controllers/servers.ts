import type { AppRouteImplementation } from "@ts-rest/express";
import type { inframindContract } from "@inframind/contract";
import prisma from "../db";
import { currentMember } from "../middleware/auth";
import { generateAgentKey } from "../services/agent-keys";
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
      include: { metrics: { orderBy: { timestamp: "desc" }, take: 1 } },
      orderBy: { name: "asc" },
      take: query.limit,
      skip: query.offset,
    }),
    prisma.server.count({ where }),
  ]);
  return list(servers, { total, limit: query.limit, offset: query.offset });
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
  return server ? ok(server) : notFound("Server");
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
  emit(organizationId, "server_deleted", params.id);
  return ok(server);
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
  emit(organizationId, "server_updated", serialize(server));
  return ok(server);
};
