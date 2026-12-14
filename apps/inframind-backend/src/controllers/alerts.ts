import type { AppRouteImplementation } from "@ts-rest/express";
import type { inframindContract } from "@inframind/contract";
import prisma from "../db";
import { currentMember } from "../middleware/auth";
import { emit } from "../socket";
import { created, list, notFound, ok, serialize } from "./helpers";

type C = typeof inframindContract;

/** Alerts belong to an organisation through their server. */
const inOrganization = (organizationId: string) => ({
  server: { organizationId },
});

const ownsAlert = async (organizationId: string, id: string) =>
  (await prisma.alert.count({
    where: { id, ...inOrganization(organizationId) },
  })) > 0;

export const getAlerts: AppRouteImplementation<C["getAlerts"]> = async ({
  req,
  query,
}) => {
  const { organizationId } = currentMember(req);
  const { serverId, severity, status, limit, offset } = query;
  const where = {
    ...inOrganization(organizationId),
    ...(serverId && { serverId }),
    ...(severity && { severity }),
    ...(status && { status }),
  };
  const [alerts, total] = await Promise.all([
    prisma.alert.findMany({
      where,
      include: { server: true },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
    prisma.alert.count({ where }),
  ]);
  return list(alerts, { total, limit, offset });
};

export const getAlertById: AppRouteImplementation<C["getAlertById"]> = async ({
  req,
  params,
}) => {
  const { organizationId } = currentMember(req);
  const alert = await prisma.alert.findFirst({
    where: { id: params.id, ...inOrganization(organizationId) },
    include: { server: true },
  });
  return alert ? ok(alert) : notFound("Alert");
};

export const createAlert: AppRouteImplementation<C["createAlert"]> = async ({
  req,
  body,
}) => {
  const { organizationId } = currentMember(req);
  const server = await prisma.server.findFirst({
    where: { id: body.serverId, organizationId },
  });
  if (!server) return notFound("Server");

  const alert = await prisma.alert.create({
    data: body,
    include: { server: true },
  });
  emit(organizationId, "new_alert", serialize(alert));
  return created(alert);
};

export const updateAlert: AppRouteImplementation<C["updateAlert"]> = async ({
  req,
  params,
  body,
}) => {
  const { user, organizationId } = currentMember(req);
  if (!(await ownsAlert(organizationId, params.id))) return notFound("Alert");
  const resolvedAt =
    body.status === undefined
      ? undefined
      : body.status === "RESOLVED"
        ? new Date()
        : null;
  const alert = await prisma.alert.update({
    where: { id: params.id },
    // userId records who last handled the alert
    data: { ...body, resolvedAt, userId: user.id },
    include: { server: true },
  });
  emit(organizationId, "alert_updated", serialize(alert));
  return ok(alert);
};

export const deleteAlert: AppRouteImplementation<C["deleteAlert"]> = async ({
  req,
  params,
}) => {
  const { organizationId } = currentMember(req);
  if (!(await ownsAlert(organizationId, params.id))) return notFound("Alert");
  const alert = await prisma.alert.delete({ where: { id: params.id } });
  emit(organizationId, "alert_deleted", params.id);
  return ok(alert);
};
