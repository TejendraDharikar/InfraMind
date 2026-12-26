import type { AppRouteImplementation } from "@ts-rest/express";
import type { authenticationContract } from "@inframind/contract";
import prisma from "../db";
import { currentMember, currentUser, findMembership } from "../middleware/auth";
import { deleteAccount as removeAccount } from "../services/account";
import { forgetAgentServers } from "../services/agent-servers";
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
import { redeemResetLink } from "../services/password-reset";
import { defaultOrganizationName, sessionBody } from "../services/session";
import { disconnectUser } from "../socket";
import { created, forbidden, ok } from "./helpers";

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

  // The account and its own organisation, which it owns, in one write.
  const user = await prisma.user.create({
    data: {
      email: body.email,
      name: body.name,
      passwordHash: await hashPassword(body.password),
      memberships: {
        create: {
          role: "SUPER_ADMIN",
          organization: {
            create: {
              name: body.organizationName ?? defaultOrganizationName(body),
            },
          },
        },
      },
    },
    include: { memberships: { include: { organization: true } } },
  });
  const { memberships, ...account } = user;
  const membership = memberships[0];
  startSession(res, user, membership.organizationId);
  return created(await sessionBody(account, membership));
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

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { passwordHash, ...publicUser } = user;
  // Signing in opens the oldest organisation; the user can switch from there.
  const membership = await findMembership(user.id, null);
  startSession(res, user, membership?.organizationId ?? null);
  return ok(await sessionBody(publicUser, membership));
};

export const logout: AppRouteImplementation<C["logout"]> = async ({ res }) => {
  endSession(res);
  return { status: 200, body: { success: true, message: "Signed out" } };
};

export const me: AppRouteImplementation<C["me"]> = async ({ req }) =>
  ok(await sessionBody(currentUser(req), req.membership ?? null));

/** Checks a password against the signed-in user's own. */
const isOwnPassword = async (id: string, password: string) => {
  const user = await prisma.user.findUnique({
    where: { id },
    omit: { passwordHash: false },
  });
  if (user?.passwordHash) return verifyPassword(password, user.passwordHash);
  await burnPasswordCheck(password); // same timing either way
  return false;
};

/**
 * Changes the signed-in user's own password. The current password is required,
 * so a session left open on someone else's computer can't be used to lock the
 * owner out. A wrong one is a 400, not a 401: the session itself is still valid.
 *
 * Every other session ends: the user's sessionVersion goes up, so tokens
 * signed before no longer verify, and their live connections are closed. This
 * browser gets a fresh cookie and stays signed in.
 */
export const changePassword: AppRouteImplementation<
  C["changePassword"]
> = async ({ req, res, body }) => {
  const { id } = currentUser(req);
  const matches = await isOwnPassword(id, body.currentPassword);
  if (!matches) {
    return {
      status: 400,
      body: { success: false, error: "Current password is incorrect" },
    };
  }

  const updated = await prisma.user.update({
    where: { id },
    data: {
      passwordHash: await hashPassword(body.newPassword),
      sessionVersion: { increment: 1 },
    },
  });
  // A reset link made before this must not undo it.
  await prisma.passwordReset.deleteMany({ where: { userId: id } });
  startSession(res, updated, req.membership?.organizationId ?? null);
  // This browser's own connection closes too; it reconnects with the new cookie.
  disconnectUser(id);
  return {
    status: 200,
    body: {
      success: true,
      message: "Password changed. You've been signed out everywhere else.",
    },
  };
};

/** Like a password change, a wrong password is a 400: the session is valid. */
export const deleteAccount: AppRouteImplementation<
  C["deleteAccount"]
> = async ({ req, res, body }) => {
  const { id } = currentUser(req);
  if (!(await isOwnPassword(id, body.password))) {
    return {
      status: 400,
      body: { success: false, error: "Password is incorrect" },
    };
  }
  const result = await removeAccount(id);
  if (!result.deleted) {
    return forbidden(
      `You're the only super admin of ${result.blockedBy}, which has other members. Make one of them a super admin first, or delete the organisation`,
    );
  }
  if (result.organizationIds.length > 0) forgetAgentServers();
  disconnectUser(id);
  endSession(res);
  return { status: 200, body: { success: true, message: "Account deleted" } };
};

/**
 * Sets a new password with a reset link. Doesn't sign in: the person does that
 * with the new password. A link that can't be used is always the same 400.
 */
export const resetPassword: AppRouteImplementation<
  C["resetPassword"]
> = async ({ body }) => {
  const userId = await redeemResetLink(body.token, body.newPassword);
  if (!userId) {
    return {
      status: 400,
      body: {
        success: false,
        error: "This link has expired or was already used. Ask for a new one",
      },
    };
  }
  disconnectUser(userId);
  return {
    status: 200,
    body: {
      success: true,
      message: "Password changed. Sign in with the new one.",
    },
  };
};

export const socketToken: AppRouteImplementation<C["socketToken"]> = async ({
  req,
}) => {
  const { user, organizationId } = currentMember(req);
  return ok({
    token: signSocketToken(user, organizationId),
    expiresIn: SOCKET_TOKEN_TTL_SECONDS,
  });
};
