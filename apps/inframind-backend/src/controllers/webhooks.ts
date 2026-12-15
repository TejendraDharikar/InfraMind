import type { AppRouteImplementation } from "@ts-rest/express";
import type { inframindContract } from "@inframind/contract";
import prisma from "../db";
import { currentMember } from "../middleware/auth";
import { created, list, notFound, ok } from "./helpers";

type C = typeof inframindContract;

/** The organisation's webhook with this id, or null. */
const findWebhook = (organizationId: string, id: string) =>
  prisma.webhook.findFirst({ where: { id, organizationId } });

export const getWebhooks: AppRouteImplementation<C["getWebhooks"]> = async ({
  req,
}) =>
  list(
    await prisma.webhook.findMany({
      where: { organizationId: currentMember(req).organizationId },
      orderBy: { createdAt: "desc" },
    }),
  );

export const createWebhook: AppRouteImplementation<
  C["createWebhook"]
> = async ({ req, body }) =>
  created(
    await prisma.webhook.create({
      data: { ...body, organizationId: currentMember(req).organizationId },
    }),
  );

export const updateWebhook: AppRouteImplementation<
  C["updateWebhook"]
> = async ({ req, params, body }) => {
  const existing = await findWebhook(
    currentMember(req).organizationId,
    params.id,
  );
  if (!existing) return notFound("Webhook");
  return ok(
    await prisma.webhook.update({ where: { id: params.id }, data: body }),
  );
};

export const toggleWebhook: AppRouteImplementation<
  C["toggleWebhook"]
> = async ({ req, params }) => {
  const existing = await findWebhook(
    currentMember(req).organizationId,
    params.id,
  );
  if (!existing) return notFound("Webhook");
  return ok(
    await prisma.webhook.update({
      where: { id: params.id },
      data: { isActive: !existing.isActive },
    }),
  );
};

export const deleteWebhook: AppRouteImplementation<
  C["deleteWebhook"]
> = async ({ req, params }) => {
  const existing = await findWebhook(
    currentMember(req).organizationId,
    params.id,
  );
  if (!existing) return notFound("Webhook");
  return ok(await prisma.webhook.delete({ where: { id: params.id } }));
};
