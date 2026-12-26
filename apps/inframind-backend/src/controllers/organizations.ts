import type { AppRouteImplementation } from "@ts-rest/express";
import type { organizationsContract } from "@inframind/contract";
import type { Response } from "express";
import prisma from "../db";
import { currentMember, currentUser, findMembership } from "../middleware/auth";
import { forgetAgentServers } from "../services/agent-servers";
import { startSession } from "../services/auth";
import { sessionBody } from "../services/session";
import { disconnectOrganization, disconnectUser } from "../socket";
import { created, forbidden, notFound, ok } from "./helpers";

type C = typeof organizationsContract;

/** Moves the session to the user's oldest remaining organisation, if any. */
const moveOn = async (res: Response, user: ReturnType<typeof currentUser>) => {
  const membership = await findMembership(user.id, null);
  startSession(res, user, membership?.organizationId ?? null);
  return ok(await sessionBody(user, membership));
};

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
  startSession(res, user, membership.organizationId);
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
  startSession(res, user, membership.organizationId);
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

/** An organisation always keeps an owner: its only SUPER_ADMIN can't leave. */
export const leaveCurrentOrganization: AppRouteImplementation<
  C["leaveCurrentOrganization"]
> = async ({ req, res }) => {
  const { user, organizationId } = currentMember(req);
  const left = await prisma.$transaction(async (tx) => {
    // Locks the organisation, so two owners can't both leave at once.
    await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${organizationId} FOR UPDATE`;
    const otherOwners = await tx.membership.count({
      where: {
        organizationId,
        role: "SUPER_ADMIN",
        userId: { not: user.id },
      },
    });
    if (otherOwners === 0) {
      const own = await tx.membership.count({
        where: { organizationId, role: "SUPER_ADMIN", userId: user.id },
      });
      if (own > 0) return false;
    }
    await tx.membership.deleteMany({
      where: { organizationId, userId: user.id },
    });
    return true;
  });
  if (!left) {
    return forbidden(
      "You're the only super admin. Make another member a super admin first, or delete the organisation",
    );
  }
  disconnectUser(user.id);
  return moveOn(res, user);
};

/** Servers, metrics, alerts, projects, webhooks and memberships go with it. */
export const deleteCurrentOrganization: AppRouteImplementation<
  C["deleteCurrentOrganization"]
> = async ({ req, res, body }) => {
  const { user, organization } = currentMember(req);
  if (body.confirmName.trim() !== organization.name) {
    return {
      status: 400,
      body: {
        success: false,
        error: "The name doesn't match this organisation's name",
      },
    };
  }
  await prisma.organization.delete({ where: { id: organization.id } });
  forgetAgentServers();
  disconnectOrganization(organization.id);
  return moveOn(res, user);
};
