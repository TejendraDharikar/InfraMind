import z from "zod";

// Mirrors the enums in apps/inframind-backend/prisma/schema.prisma.
// Keep both in sync: Prisma is the storage truth, this is the wire truth.

export const RoleSchema = z.enum(["SUPER_ADMIN", "ADMIN", "MEMBER", "VIEWER"]);
export type TRole = z.infer<typeof RoleSchema>;

export const PlanSchema = z.enum(["FREE", "PRO", "ENTERPRISE"]);
export type TPlan = z.infer<typeof PlanSchema>;

export const ServerStatusSchema = z.enum(["ONLINE", "OFFLINE", "DEGRADED"]);
export type TServerStatus = z.infer<typeof ServerStatusSchema>;

export const AlertSeveritySchema = z.enum(["INFO", "WARNING", "CRITICAL"]);
export type TAlertSeverity = z.infer<typeof AlertSeveritySchema>;

export const AlertStatusSchema = z.enum(["OPEN", "ACKNOWLEDGED", "RESOLVED"]);
export type TAlertStatus = z.infer<typeof AlertStatusSchema>;
