import prisma from "../db";
import type { CurrentMembership, SessionUser } from "../middleware/auth";

/**
 * What `GET /auth/me` and every sign-in response return: the user, their
 * current organisation and role there (null with no organisation), and all
 * their organisations, for the switcher.
 */
export const sessionBody = async (
  user: SessionUser,
  membership: CurrentMembership | null,
) => {
  const memberships = await prisma.membership.findMany({
    where: { userId: user.id },
    include: { organization: true },
    orderBy: { createdAt: "asc" },
  });
  return {
    ...user,
    role: membership?.role ?? null,
    organization: membership?.organization ?? null,
    organizations: memberships.map((m) => ({
      ...m.organization,
      role: m.role,
    })),
  };
};

/** The name of a new account's own organisation when none is given. */
export const defaultOrganizationName = (user: {
  name?: string | null;
  email: string;
}) => `${user.name?.trim() || user.email.split("@")[0]}'s organisation`;
