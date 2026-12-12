import z from "zod";
import { envelope } from "../common";

export const DashboardSummarySchema = z.object({
  summary: z.object({
    totalServers: z.number(),
    totalAlerts: z.number(),
    criticalAlerts: z.number(),
    warningAlerts: z.number(),
  }),
  serverStatus: z.object({
    online: z.number(),
    degraded: z.number(),
    offline: z.number(),
  }),
  metrics: z.object({
    average: z.object({
      cpu: z.number(),
      memory: z.number(),
      network: z.number(),
      disk: z.number(),
    }),
    recentDataPoints: z.number(),
  }),
});

export type TDashboardSummarySchema = z.infer<typeof DashboardSummarySchema>;

export const DashboardSummaryResponseSchema = envelope(
  DashboardSummarySchema,
).extend({ timestamp: z.string() });

export type TDashboardSummaryResponseSchema = z.infer<
  typeof DashboardSummaryResponseSchema
>;
