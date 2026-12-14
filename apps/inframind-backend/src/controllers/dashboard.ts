import type { AppRouteImplementation } from "@ts-rest/express";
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
  const alerts = { server: servers, status: "OPEN" as const };

  const [
    totalServers,
    openAlerts,
    criticalAlerts,
    warningAlerts,
    online,
    degraded,
    offline,
    averages,
  ] = await Promise.all([
    prisma.server.count({ where: servers }),
    prisma.alert.count({ where: alerts }),
    prisma.alert.count({ where: { ...alerts, severity: "CRITICAL" } }),
    prisma.alert.count({ where: { ...alerts, severity: "WARNING" } }),
    prisma.server.count({ where: { ...servers, status: "ONLINE" } }),
    prisma.server.count({ where: { ...servers, status: "DEGRADED" } }),
    prisma.server.count({ where: { ...servers, status: "OFFLINE" } }),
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

  return {
    status: 200,
    body: {
      success: true,
      data: {
        summary: {
          totalServers,
          totalAlerts: openAlerts,
          criticalAlerts,
          warningAlerts,
        },
        serverStatus: { online, degraded, offline },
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
