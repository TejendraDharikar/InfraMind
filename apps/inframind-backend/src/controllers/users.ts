import type { AppRouteImplementation } from "@ts-rest/express";
import type { Role } from "@prisma/client";
import { ROLE_RANK, type usersContract } from "@inframind/contract";
import prisma from "../db";
import { currentUser, type SessionUser } from "../middleware/auth";
import { hashPassword } from "../services/password";
import { created, forbidden, list, notFound, ok } from "./helpers";

type C = typeof usersContract;

/**
 * SUPER_ADMIN manages everyone; anyone else (the router already requires
 * ADMIN) only manages roles strictly below their own.
 */
const canManage = (actor: SessionUser, role: Role) =>
  actor.role === "SUPER_ADMIN" || ROLE_RANK[role] < ROLE_RANK[actor.role];

export const getUsers: AppRouteImplementation<C["getUsers"]> = async () =>
  list(await prisma.user.findMany({ orderBy: { createdAt: "asc" } }));

export const getUserById: AppRouteImplementation<C["getUserById"]> = async ({
  params,
}) => {
  const user = await prisma.user.findUnique({ where: { id: params.id } });
  return user ? ok(user) : notFound("User");
};

export const createUser: AppRouteImplementation<C["createUser"]> = async ({
  req,
  body,
}) => {
  const actor = currentUser(req);
  if (!canManage(actor, body.role)) {
    return forbidden(`You cannot create users with the ${body.role} role`);
  }
  const { password, ...data } = body;
  return created(
    await prisma.user.create({
      data: { ...data, passwordHash: await hashPassword(password) },
    }),
  );
};

export const updateUser: AppRouteImplementation<C["updateUser"]> = async ({
  req,
  params,
  body,
}) => {
  const actor = currentUser(req);
  const target = await prisma.user.findUnique({ where: { id: params.id } });
  if (!target) return notFound("User");

  if (target.id === actor.id) {
    // Anyone may edit their own name and email, never their own role.
    if (body.role && body.role !== actor.role) {
      return forbidden("You cannot change your own role");
    }
  } else {
    if (!canManage(actor, target.role)) {
      return forbidden(`You cannot manage users with the ${target.role} role`);
    }
    if (body.role && !canManage(actor, body.role)) {
      return forbidden(`You cannot grant the ${body.role} role`);
    }
  }

  return ok(await prisma.user.update({ where: { id: params.id }, data: body }));
};

export const deleteUser: AppRouteImplementation<C["deleteUser"]> = async ({
  req,
  params,
}) => {
  const actor = currentUser(req);
  if (params.id === actor.id) {
    return forbidden("You cannot delete your own account");
  }

  const target = await prisma.user.findUnique({ where: { id: params.id } });
  if (!target) return notFound("User");
  if (!canManage(actor, target.role)) {
    return forbidden(`You cannot manage users with the ${target.role} role`);
  }

  return ok(await prisma.user.delete({ where: { id: params.id } }));
};
