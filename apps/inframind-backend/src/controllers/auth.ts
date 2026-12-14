import type { AppRouteImplementation } from "@ts-rest/express";
import type { authenticationContract } from "@inframind/contract";
import prisma from "../db";
import { currentUser } from "../middleware/auth";
import {
  endSession,
  signSocketToken,
  SOCKET_TOKEN_TTL_SECONDS,
  startSession,
} from "../services/auth";
import {
  burnPasswordCheck,
  hashPassword,
  verifyPassword,
} from "../services/password";
import { created, ok } from "./helpers";

type C = typeof authenticationContract;

const invalidCredentials = {
  status: 401 as const,
  body: { success: false as const, error: "Invalid email or password" },
};

export const register: AppRouteImplementation<C["register"]> = async ({
  body,
  res,
}) => {
  const existing = await prisma.user.findUnique({
    where: { email: body.email },
  });
  if (existing) {
    return {
      status: 409,
      body: {
        success: false,
        error: "An account with this email already exists",
      },
    };
  }

  const user = await prisma.user.create({
    data: {
      email: body.email,
      name: body.name,
      role: "MEMBER",
      passwordHash: await hashPassword(body.password),
    },
  });
  startSession(res, user.id);
  return created(user);
};

export const login: AppRouteImplementation<C["login"]> = async ({
  body,
  res,
}) => {
  const user = await prisma.user.findUnique({
    where: { email: body.email },
    omit: { passwordHash: false },
  });

  if (!user?.passwordHash) {
    await burnPasswordCheck(body.password);
    return invalidCredentials;
  }
  if (!(await verifyPassword(body.password, user.passwordHash))) {
    return invalidCredentials;
  }

  startSession(res, user.id);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { passwordHash, ...publicUser } = user;
  return ok(publicUser);
};

export const logout: AppRouteImplementation<C["logout"]> = async ({ res }) => {
  endSession(res);
  return { status: 200, body: { success: true, message: "Signed out" } };
};

export const me: AppRouteImplementation<C["me"]> = async ({ req }) =>
  ok(currentUser(req));

export const socketToken: AppRouteImplementation<C["socketToken"]> = async ({
  req,
}) =>
  ok({
    token: signSocketToken(currentUser(req).id),
    expiresIn: SOCKET_TOKEN_TTL_SECONDS,
  });
