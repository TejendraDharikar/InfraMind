import { createHash, randomBytes } from "crypto";
import { hasRole } from "@inframind/contract";
import prisma from "../db";
import { canManage } from "./members";
import { hashPassword } from "./password";

/** How long a link works. Long enough to pass it on by hand. */
const LINK_TTL_MS = 24 * 60 * 60 * 1000;

/** Tokens are long and random, so a fast hash is enough (as for agent keys). */
const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

/** Who made a link: an admin in one of their organisations. */
export interface ResetAuthor {
  userId: string;
  organizationId: string;
}

export type ResetRefusal = "not-a-member" | "outranked" | "other-organisations";

/**
 * Why `author` may not reset this account's password, or null if they may.
 * They must manage the person in their organisation, and the person must
 * belong to no other: a password opens every organisation of an account, so
 * otherwise an admin of one could get into another.
 */
export const resetRefusal = async (
  author: ResetAuthor,
  userId: string,
): Promise<ResetRefusal | null> => {
  const [actor, memberships] = await Promise.all([
    prisma.membership.findUnique({
      where: { userId_organizationId: author },
    }),
    prisma.membership.findMany({ where: { userId } }),
  ]);
  const target = memberships.find(
    (m) => m.organizationId === author.organizationId,
  );
  if (!target) return "not-a-member";
  if (
    !actor ||
    !hasRole(actor.role, "ADMIN") ||
    !canManage(actor.role, target.role)
  ) {
    return "outranked";
  }
  return memberships.length > 1 ? "other-organisations" : null;
};

/**
 * Makes a reset link for an account, replacing any earlier one. `author` is
 * null when the site's owner makes it. The caller checks `resetRefusal`.
 */
export const createResetLink = async (
  userId: string,
  author: ResetAuthor | null,
  site: string,
) => {
  const token = randomBytes(32).toString("base64url");
  const link = {
    tokenHash: hashToken(token),
    createdById: author?.userId ?? null,
    organizationId: author?.organizationId ?? null,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + LINK_TTL_MS),
  };
  await prisma.passwordReset.upsert({
    where: { userId },
    create: { userId, ...link },
    update: link,
  });
  // After the #, so the token never reaches a server's logs or a link preview.
  return { url: `${site}/reset-password#${token}`, expiresAt: link.expiresAt };
};

/**
 * Sets a new password with a link's token and ends all of the account's
 * sessions. Returns the user's id, or null when the link can't be used: it is
 * unknown, expired, used or replaced, or its author has lost the right to it.
 */
export const redeemResetLink = async (token: string, newPassword: string) => {
  const tokenHash = hashToken(token);
  const link = await prisma.passwordReset.findUnique({ where: { tokenHash } });
  if (!link || link.expiresAt <= new Date()) return null;
  if (link.createdById && link.organizationId) {
    const author = {
      userId: link.createdById,
      organizationId: link.organizationId,
    };
    if (await resetRefusal(author, link.userId)) return null;
  }

  const passwordHash = await hashPassword(newPassword);
  return prisma.$transaction(async (tx) => {
    // Of two requests with the same link, only one deletes it.
    const { count } = await tx.passwordReset.deleteMany({
      where: { tokenHash },
    });
    if (count === 0) return null;
    await tx.user.update({
      where: { id: link.userId },
      data: { passwordHash, sessionVersion: { increment: 1 } },
    });
    return link.userId;
  });
};
