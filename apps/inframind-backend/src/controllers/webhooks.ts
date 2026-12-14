import type { AppRouteImplementation } from "@ts-rest/express";
import type { inframindContract } from "@inframind/contract";
import prisma from "../db";
import { created, list, notFound, ok } from "./helpers";

type C = typeof inframindContract;

export const getWebhooks: AppRouteImplementation<C["getWebhooks"]> = async () =>
  list(await prisma.webhook.findMany({ orderBy: { createdAt: "desc" } }));

export const createWebhook: AppRouteImplementation<
  C["createWebhook"]
> = async ({ body }) => created(await prisma.webhook.create({ data: body }));

export const updateWebhook: AppRouteImplementation<
  C["updateWebhook"]
> = async ({ params, body }) =>
  ok(await prisma.webhook.update({ where: { id: params.id }, data: body }));

export const toggleWebhook: AppRouteImplementation<
  C["toggleWebhook"]
> = async ({ params }) => {
  const existing = await prisma.webhook.findUnique({
    where: { id: params.id },
  });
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
> = async ({ params }) =>
  ok(await prisma.webhook.delete({ where: { id: params.id } }));
