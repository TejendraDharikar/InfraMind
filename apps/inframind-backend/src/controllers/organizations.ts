import type { AppRouteImplementation } from "@ts-rest/express";
import type { organizationsContract } from "@inframind/contract";
import prisma from "../db";
import { currentMember, currentUser } from "../middleware/auth";
import { startSession } from "../services/auth";
import { sessionBody } from "../services/session";
import { created, notFound, ok } from "./helpers";

type C = typeof organizationsContract;

/** Anyone signed in can start an organisation; they own it and switch to it. */
export const createOrganization: AppRouteImplementation<
  C["createOrganization"]
> = async ({ req, res, body }) => {
  const user = currentUser(req);
  const membership = await prisma.membership.create({
    data: {
      user: { connect: { id: user.id } },
      role: "SUPER_ADMIN",
      organization: { create: { name: body.name } },
    },
    include: { organization: true },
  });
  startSession(res, user.id, membership.organizationId);
  return created(await sessionBody(user, membership));
};

/** Only an organisation the user belongs to can become the current one. */
export const switchOrganization: AppRouteImplementation<
  C["switchOrganization"]
> = async ({ req, res, params }) => {
  const user = currentUser(req);
  const membership = await prisma.membership.findUnique({
    where: {
      userId_organizationId: { userId: user.id, organizationId: params.id },
    },
    include: { organization: true },
  });
  if (!membership) return notFound("Organisation");
  startSession(res, user.id, membership.organizationId);
  return ok(await sessionBody(user, membership));
};

export const updateCurrentOrganization: AppRouteImplementation<
  C["updateCurrentOrganization"]
> = async ({ req, body }) =>
  ok(
    await prisma.organization.update({
      where: { id: currentMember(req).organizationId },
      data: { name: body.name },
    }),
  );
