import type { AppRouteImplementation } from "@ts-rest/express";
import type { subscriptionsContract } from "@inframind/contract";
import prisma from "../db";
import { currentMember } from "../middleware/auth";
import { created, list, notFound, ok } from "./helpers";

type C = typeof subscriptionsContract;

/** Subscriptions are billed to the current organisation. */
export const getSubscriptions: AppRouteImplementation<
  C["getSubscriptions"]
> = async ({ req }) =>
  list(
    await prisma.subscription.findMany({
      where: { organizationId: currentMember(req).organizationId },
      orderBy: { startedAt: "desc" },
    }),
  );

export const createSubscription: AppRouteImplementation<
  C["createSubscription"]
> = async ({ req, body }) =>
  created(
    await prisma.subscription.create({
      data: {
        organizationId: currentMember(req).organizationId,
        plan: body.plan,
        status: "ACTIVE",
        endsAt: body.endsAt ? new Date(body.endsAt) : null,
      },
    }),
  );

export const cancelSubscription: AppRouteImplementation<
  C["cancelSubscription"]
> = async ({ req, params }) => {
  const { organizationId } = currentMember(req);
  const existing = await prisma.subscription.count({
    where: { id: params.id, organizationId },
  });
  if (!existing) return notFound("Subscription");
  return ok(
    await prisma.subscription.update({
      where: { id: params.id },
      data: { status: "CANCELLED", endsAt: new Date() },
    }),
  );
};
