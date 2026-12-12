import type { AppRouteImplementation } from '@ts-rest/express';
import type { dashboardContract } from '@inframind/contract';
import prisma from '../db';

type C = typeof dashboardContract;

const round2 = (n: number) => Math.round(n * 100) / 100;

export const getDashboardSummary: AppRouteImplementation<
  C['getDashboardSummary']
> = async () => {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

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
    prisma.server.count(),
    prisma.alert.count({ where: { status: 'OPEN' } }),
    prisma.alert.count({ where: { status: 'OPEN', severity: 'CRITICAL' } }),
    prisma.alert.count({ where: { status: 'OPEN', severity: 'WARNING' } }),
    prisma.server.count({ where: { status: 'ONLINE' } }),
    prisma.server.count({ where: { status: 'DEGRADED' } }),
    prisma.server.count({ where: { status: 'OFFLINE' } }),
    prisma.metric.aggregate({
      where: { timestamp: { gte: since } },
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
