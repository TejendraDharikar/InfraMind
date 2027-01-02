"use client";

import { useCallback, useEffect, useState } from "react";
import DashboardLayout from "../components/DashboardLayout";
import StatCard from "../components/StatCard";
import ServerStatusGrid from "../components/ServerStatusGrid";
import MetricsChart from "../components/MetricsChart";
import Alerts from "../components/Alerts";
import DraggableDashboard from "../components/DraggableDashboard";
import GettingStarted from "../components/GettingStarted";
import { api, errorMessage, type Alert, type DashboardSummary, type Metric, type Server } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useSocketEvent } from "../lib/socket";

const MAX_CHART_POINTS = 24;

export default function Home() {
  return (
    <DashboardLayout>
      <Overview />
    </DashboardLayout>
  );
}

function Overview() {
  const { can } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [servers, setServers] = useState<Server[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [chartServerId, setChartServerId] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<Metric[]>([]);

  const refreshSummary = useCallback(async () => {
    try {
      setSummary(await api.getDashboardSummary());
    } catch {
      // Keep showing the last summary; the next event or reload will retry.
    }
  }, []);

  useEffect(() => {
    const load = async () => {
      try {
        const [summaryData, serverData, alertData] = await Promise.all([
          api.getDashboardSummary(),
          api.getServers(),
          api.getAlerts({ status: "OPEN", limit: 50 }),
        ]);
        setSummary(summaryData);
        setServers(serverData);
        setAlerts(alertData);

        const first = serverData.find((s) => s.metrics?.length) ?? serverData[0];
        if (first) {
          setChartServerId(first.id);
          setMetrics(await api.getLatestMetrics(first.id, MAX_CHART_POINTS));
        }
        setError(null);
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setIsLoading(false);
      }
    };
    load();
  }, []);

  // ---------------------------------------------------------- live updates

  useSocketEvent("new_metric", (metric) => {
    if (metric.serverId === chartServerId) {
      setMetrics((prev) => [...prev, metric].slice(-MAX_CHART_POINTS));
    }
    setServers((prev) =>
      prev.map((s) => (s.id === metric.serverId ? { ...s, metrics: [metric] } : s)),
    );
  });

  useSocketEvent("new_alert", (alert) => {
    if (alert.status === "OPEN") setAlerts((prev) => [alert, ...prev].slice(0, 50));
    refreshSummary();
  });

  useSocketEvent("alert_updated", (updated) => {
    setAlerts((prev) => {
      const others = prev.filter((a) => a.id !== updated.id);
      return updated.status === "OPEN" ? [updated, ...others] : others;
    });
    refreshSummary();
  });

  useSocketEvent("alert_deleted", (id) => {
    setAlerts((prev) => prev.filter((a) => a.id !== id));
    refreshSummary();
  });

  useSocketEvent("server_updated", (updated) => {
    setServers((prev) =>
      prev.map((s) => (s.id === updated.id ? { ...updated, metrics: s.metrics } : s)),
    );
    refreshSummary();
  });

  useSocketEvent("server_deleted", (id) => {
    setServers((prev) => prev.filter((s) => s.id !== id));
    refreshSummary();
  });

  const chartServer = servers.find((s) => s.id === chartServerId);

  return (
    <>
      <div className="mb-8 flex justify-between items-end">
        <div>
          <h1 className="text-2xl font-bold text-white mb-2">Infrastructure Overview</h1>
          <p className="text-slate-400">How your servers are doing right now.</p>
        </div>
      </div>

      {error && (
        <div role="alert" className="mb-6 bg-red-500/10 border border-red-500/20 text-red-400 px-4 py-3 rounded-lg text-sm">
          Couldn&apos;t load the dashboard: {error}
        </div>
      )}

      {!isLoading && !error && servers.length === 0 && (
        <GettingStarted canEdit={can("MEMBER")} />
      )}

      <DraggableDashboard>
        {{
          stats: (
            <div className="enter-each grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
              <StatCard
                title="Total Servers"
                value={summary?.summary.totalServers ?? 0}
                icon="🖥️"
                isLoading={isLoading}
              />
              <StatCard
                title="Open Alerts"
                value={summary?.summary.totalAlerts ?? 0}
                icon="⚠️"
                isLoading={isLoading}
              />
              <StatCard
                title="Avg CPU (24h)"
                value={`${summary?.metrics.average.cpu ?? 0}%`}
                icon="⚡"
                isLoading={isLoading}
              />
              <StatCard
                title="Avg Memory (24h)"
                value={`${summary?.metrics.average.memory ?? 0}%`}
                icon="🧠"
                isLoading={isLoading}
              />
            </div>
          ),
          chart: (
            <MetricsChart
              data={metrics}
              isLoading={isLoading}
              title={chartServer ? `Resource usage · ${chartServer.name}` : undefined}
            />
          ),
          alerts: <Alerts alerts={alerts} isLoading={isLoading} />,
          serverGrid: (
            <div className="h-full">
              <h2 className="text-lg font-semibold text-slate-100 mb-4">Server Status</h2>
              <ServerStatusGrid servers={servers} isLoading={isLoading} />
            </div>
          ),
        }}
      </DraggableDashboard>
    </>
  );
}
