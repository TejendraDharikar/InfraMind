import type { AppRouteImplementation } from "@ts-rest/express";
import type { ServerStatus, Severity } from "@prisma/client";
import type { dashboardContract } from "@inframind/contract";
import prisma from "../db";
import { currentMember } from "../middleware/auth";

type C = typeof dashboardContract;

const round2 = (n: number) => Math.round(n * 100) / 100;

export const getDashboardSummary: AppRouteImplementation<
  C["getDashboardSummary"]
> = async ({ req }) => {
  const { organizationId } = currentMember(req);
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  // Alerts and metrics belong to the organisation through their server.
  const servers = { organizationId };

  const [serverGroups, alertGroups, averages] = await Promise.all([
    prisma.server.groupBy({
      by: ["status"],
      where: servers,
      _count: { _all: true },
    }),
    prisma.alert.groupBy({
      by: ["severity"],
      where: { server: servers, status: "OPEN" },
      _count: { _all: true },
    }),
    prisma.metric.aggregate({
      where: { server: servers, timestamp: { gte: since } },
      _avg: {
        cpuUsage: true,
        memoryUsage: true,
        networkUsage: true,
        diskUsage: true,
      },
      _count: { _all: true },
    }),
  ]);
  const total = (groups: { _count: { _all: number } }[]) =>
    groups.reduce((sum, group) => sum + group._count._all, 0);
  const serversWith = (status: ServerStatus) =>
    total(serverGroups.filter((group) => group.status === status));
  const alertsWith = (severity: Severity) =>
    total(alertGroups.filter((group) => group.severity === severity));

  return {
    status: 200,
    body: {
      success: true,
      data: {
        summary: {
          totalServers: total(serverGroups),
          totalAlerts: total(alertGroups),
          criticalAlerts: alertsWith("CRITICAL"),
          warningAlerts: alertsWith("WARNING"),
        },
        serverStatus: {
          online: serversWith("ONLINE"),
          degraded: serversWith("DEGRADED"),
          offline: serversWith("OFFLINE"),
        },
        metrics: {
          average: {
            cpu: round2(averages._avg.cpuUsage ?? 0),
            memory: round2(averages._avg.memoryUsage ?? 0),
            network: round2(averages._avg.networkUsage ?? 0),
            disk: round2(averages._avg.diskUsage ?? 0),
          },
          recentDataPoints: averages._count._all,
        },
      },
      timestamp: new Date().toISOString(),
    },
  };
};
