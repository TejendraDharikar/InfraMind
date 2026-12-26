import prisma from "../db";

type Result =
  | { deleted: true; organizationIds: string[] }
  | { deleted: false; blockedBy: string };

/**
 * Deletes an account for good. An organisation it was alone in goes with it,
 * including its servers, metrics, alerts, projects and webhooks. Refused while
 * it is the only SUPER_ADMIN of an organisation that has other members, since
 * they would be left without an owner; `blockedBy` is that organisation's name.
 */
export const deleteAccount = async (userId: string): Promise<Result> =>
  prisma.$transaction(
    async (tx) => {
      // Locks the organisations (always in the same order), so two owners
      // can't both go at once.
      await tx.$queryRaw`
        SELECT o.id FROM "Organization" o
        JOIN "Membership" m ON m."organizationId" = o.id
        WHERE m."userId" = ${userId} ORDER BY o.id FOR UPDATE OF o`;
      const memberships = await tx.membership.findMany({
        where: { userId },
        include: { organization: true },
      });

      const alone: string[] = [];
      const heirs: { organizationId: string; ownerId: string }[] = [];
      for (const { organizationId, organization } of memberships) {
        const others = await tx.membership.findMany({
          where: { organizationId, userId: { not: userId } },
          orderBy: { createdAt: "asc" },
        });
        const owner = others.find((other) => other.role === "SUPER_ADMIN");
        if (others.length === 0) alone.push(organizationId);
        else if (!owner)
          return { deleted: false, blockedBy: organization.name };
        else heirs.push({ organizationId, ownerId: owner.userId });
      }

      await tx.organization.deleteMany({ where: { id: { in: alone } } });
      // Projects always have an owner: they pass to the longest-standing one.
      for (const { organizationId, ownerId } of heirs) {
        await tx.project.updateMany({
          where: { organizationId, ownerId: userId },
          data: { ownerId },
        });
      }
      // Projects in organisations the account has left keep an owner as well.
      const left = await tx.project.findMany({
        where: { ownerId: userId },
        select: { id: true, organizationId: true },
      });
      for (const project of left) {
        const owner = await tx.membership.findFirst({
          where: {
            organizationId: project.organizationId,
            role: "SUPER_ADMIN",
          },
          orderBy: { createdAt: "asc" },
        });
        if (owner) {
          await tx.project.update({
            where: { id: project.id },
            data: { ownerId: owner.userId },
          });
        }
      }
      await tx.user.delete({ where: { id: userId } });
      return { deleted: true, organizationIds: alone };
    },
    // An organisation can hold a month of readings.
    { timeout: 60_000 },
  );
