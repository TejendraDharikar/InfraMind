import type { Role } from "@prisma/client";
import { ROLE_RANK } from "@inframind/contract";

/**
 * SUPER_ADMIN manages everyone; anyone else (the routes already require
 * ADMIN) only manages roles strictly below their own.
 */
export const canManage = (actorRole: Role, role: Role) =>
  actorRole === "SUPER_ADMIN" || ROLE_RANK[role] < ROLE_RANK[actorRole];
