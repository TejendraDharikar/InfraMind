import type { AppRouteImplementation } from "@ts-rest/express";
import type { inframindContract } from "@inframind/contract";
import prisma from "../db";
import { currentUser } from "../middleware/auth";
import { generateAgentKey } from "../services/agent-keys";
import { emit } from "../socket";
import { created, list, notFound, ok, serialize } from "./helpers";

type C = typeof inframindContract;

export const getServers: AppRouteImplementation<C["getServers"]> = async ({
  query,
}) => {
  const where = query.status ? { status: query.status } : {};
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
> = async ({ params }) => {
  const server = await prisma.server.findUnique({
    where: { id: params.id },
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
}) =>
  created(
    await prisma.server.create({
      data: { ...body, userId: currentUser(req).id },
    }),
  );

export const updateServer: AppRouteImplementation<C["updateServer"]> = async ({
  params,
  body,
}) => {
  const server = await prisma.server.update({
    where: { id: params.id },
    data: body,
  });
  emit("server_updated", serialize(server));
  return ok(server);
};

export const deleteServer: AppRouteImplementation<C["deleteServer"]> = async ({
  params,
}) => {
  const server = await prisma.server.delete({ where: { id: params.id } });
  emit("server_deleted", params.id);
  return ok(server);
};

/** A new key replaces the old one at once: the old agent stops being accepted. */
export const createAgentKey: AppRouteImplementation<
  C["createAgentKey"]
> = async ({ params }) => {
  const { key, prefix, hash } = generateAgentKey();
  const server = await prisma.server.update({
    where: { id: params.id },
    data: { agentKeyHash: hash, agentKeyPrefix: prefix },
  });
  emit("server_updated", serialize(server));
  return created({ key, prefix, server });
};

export const revokeAgentKey: AppRouteImplementation<
  C["revokeAgentKey"]
> = async ({ params }) => {
  const server = await prisma.server.update({
    where: { id: params.id },
    data: { agentKeyHash: null, agentKeyPrefix: null },
  });
  emit("server_updated", serialize(server));
  return ok(server);
};
