import type { AppRouteImplementation } from "@ts-rest/express";
import type { Membership, Role } from "@prisma/client";
import { ROLE_RANK, type usersContract } from "@inframind/contract";
import prisma from "../db";
import { currentMember, type SessionUser } from "../middleware/auth";
import { hashPassword } from "../services/password";
import { disconnectUser } from "../socket";
import { created, forbidden, list, notFound, ok } from "./helpers";

type C = typeof usersContract;

/**
 * These routes manage the members of the current organisation. An account
 * can belong to several organisations, so removing a member ends their
 * membership here and leaves the account (and its other memberships) alone.
 */

/** A member as the API shows them: the account plus its role here. */
const asMember = (membership: Membership & { user: SessionUser }) => ({
  ...membership.user,
  role: membership.role,
});

/**
 * SUPER_ADMIN manages everyone; anyone else (the router already requires
 * ADMIN) only manages roles strictly below their own.
 */
const canManage = (actorRole: Role, role: Role) =>
  actorRole === "SUPER_ADMIN" || ROLE_RANK[role] < ROLE_RANK[actorRole];

const findMember = (organizationId: string, userId: string) =>
  prisma.membership.findUnique({
    where: { userId_organizationId: { userId, organizationId } },
    include: { user: true },
  });

export const getUsers: AppRouteImplementation<C["getUsers"]> = async ({
  req,
}) => {
  const memberships = await prisma.membership.findMany({
    where: { organizationId: currentMember(req).organizationId },
    include: { user: true },
    orderBy: { createdAt: "asc" },
  });
  return list(memberships.map(asMember));
};

export const getUserById: AppRouteImplementation<C["getUserById"]> = async ({
  req,
  params,
}) => {
  const membership = await findMember(
    currentMember(req).organizationId,
    params.id,
  );
  return membership ? ok(asMember(membership)) : notFound("User");
};

export const createUser: AppRouteImplementation<C["createUser"]> = async ({
  req,
  body,
}) => {
  const actor = currentMember(req);
  if (!canManage(actor.role, body.role)) {
    return forbidden(`You cannot add members with the ${body.role} role`);
  }

  const existing = await prisma.user.findUnique({
    where: { email: body.email },
  });

  if (existing) {
    // An existing account joins as it is: its password is never changed.
    if (await findMember(actor.organizationId, existing.id)) {
      return {
        status: 409,
        body: {
          success: false,
          error: "This person is already a member of the organisation",
        },
      };
    }
    const membership = await prisma.membership.create({
      data: {
        userId: existing.id,
        organizationId: actor.organizationId,
        role: body.role,
      },
      include: { user: true },
    });
    return created(asMember(membership));
  }

  if (!body.password) {
    return {
      status: 400,
      body: {
        success: false,
        error: "A password is required to create a new account",
      },
    };
  }
  const user = await prisma.user.create({
    data: {
      email: body.email,
      name: body.name,
      passwordHash: await hashPassword(body.password),
      memberships: {
        create: { organizationId: actor.organizationId, role: body.role },
      },
    },
  });
  return created({ ...user, role: body.role });
};

export const updateUser: AppRouteImplementation<C["updateUser"]> = async ({
  req,
  params,
  body,
}) => {
  const actor = currentMember(req);
  const target = await findMember(actor.organizationId, params.id);
  if (!target) return notFound("User");
  const { role, ...details } = body;

  if (target.userId === actor.user.id) {
    // Anyone may edit their own name and email, never their own role.
    if (role && role !== actor.role) {
      return forbidden("You cannot change your own role");
    }
    const user = await prisma.user.update({
      where: { id: actor.user.id },
      data: details,
    });
    return ok({ ...user, role: target.role });
  }

  // Another member's account may belong to other organisations too, so its
  // name and email are theirs to change. Admins change only the role here.
  if (details.email !== undefined || details.name !== undefined) {
    return forbidden("You can only change another member's role");
  }
  if (!canManage(actor.role, target.role)) {
    return forbidden(`You cannot manage members with the ${target.role} role`);
  }
  if (role && !canManage(actor.role, role)) {
    return forbidden(`You cannot grant the ${role} role`);
  }

  const membership = role
    ? await prisma.membership.update({
        where: { id: target.id },
        data: { role },
        include: { user: true },
      })
    : target;
  return ok(asMember(membership));
};

export const deleteUser: AppRouteImplementation<C["deleteUser"]> = async ({
  req,
  params,
}) => {
  const actor = currentMember(req);
  if (params.id === actor.user.id) {
    return forbidden("You cannot remove yourself from the organisation");
  }

  const target = await findMember(actor.organizationId, params.id);
  if (!target) return notFound("User");
  if (!canManage(actor.role, target.role)) {
    return forbidden(`You cannot manage members with the ${target.role} role`);
  }

  await prisma.membership.delete({ where: { id: target.id } });
  // Stops this organisation's live events reaching them; they reconnect to
  // whichever organisation they still belong to.
  disconnectUser(target.userId);
  return ok(asMember(target));
};
