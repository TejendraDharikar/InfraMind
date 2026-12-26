import type { AppRouteImplementation } from "@ts-rest/express";
import type { Membership } from "@prisma/client";
import type { usersContract } from "@inframind/contract";
import { env } from "../config/env";
import prisma from "../db";
import { currentMember, type SessionUser } from "../middleware/auth";
import { canManage } from "../services/members";
import { hashPassword } from "../services/password";
import {
  createResetLink,
  resetRefusal,
  type ResetRefusal,
} from "../services/password-reset";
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

const REFUSAL: Record<Exclude<ResetRefusal, "not-a-member">, string> = {
  outranked: "You cannot reset the password of a member with this role",
  "other-organisations":
    "This person also belongs to another organisation, so you can't reset their password. Ask whoever runs Inframind for a link",
};

/** The admin passes the link on; the person chooses the password themselves. */
export const createPasswordReset: AppRouteImplementation<
  C["createPasswordReset"]
> = async ({ req, params }) => {
  const { user, organizationId } = currentMember(req);
  if (params.id === user.id) {
    return forbidden("Change your own password under Settings");
  }
  const author = { userId: user.id, organizationId };
  const refusal = await resetRefusal(author, params.id);
  if (refusal === "not-a-member") return notFound("User");
  if (refusal) return forbidden(REFUSAL[refusal]);
  return created(await createResetLink(params.id, author, env.frontendOrigin));
};
