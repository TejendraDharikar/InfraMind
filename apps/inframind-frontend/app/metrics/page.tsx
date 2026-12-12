"use client";

import { useState, useEffect } from "react";
import DashboardLayout from "../components/DashboardLayout";
import MetricsChart from "../components/MetricsChart";
import { api, errorMessage, type Metric, type Server } from "../lib/api";
import { useSocketEvent } from "../lib/socket";
import { CRITICAL_AT } from "../lib/status";

const MAX_POINTS = 24;

export default function MetricsPage() {
  return (
    <DashboardLayout>
      <MetricsExplorer />
    </DashboardLayout>
  );
}

function MetricsExplorer() {
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [servers, setServers] = useState<Server[]>([]);
  const [selectedServerId, setSelectedServerId] = useState("");
  const [metrics, setMetrics] = useState<Metric[]>([]);

  useEffect(() => {
    api
      .getServers()
      .then((data) => {
        setServers(data);
        if (data[0]) setSelectedServerId(data[0].id);
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedServerId) return;
    let cancelled = false;
    api
      .getLatestMetrics(selectedServerId, MAX_POINTS)
      .then((data) => {
        if (!cancelled) setMetrics(data);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [selectedServerId]);

  useSocketEvent("new_metric", (metric) => {
    if (metric.serverId === selectedServerId) {
      setMetrics((prev) => [...prev, metric].slice(-MAX_POINTS));
    }
  });

  const newestFirst = [...metrics].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
  );
  const tone = (value: number, limit: number) =>
    value >= limit ? "text-red-400" : "text-slate-300";

  return (
    <>
      <div className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white mb-2">Metrics Explorer</h1>
          <p className="text-slate-400">Deep-dive into server performance and recent resource utilization.</p>
        </div>

        <div className="flex items-center gap-3">
          <label htmlFor="server" className="text-sm font-medium text-slate-300">
            Target Server:
          </label>
          <select
            id="server"
            value={selectedServerId}
            onChange={(e) => setSelectedServerId(e.target.value)}
            disabled={isLoading || servers.length === 0}
            className="bg-navy-800 border border-white/10 text-slate-200 text-sm rounded-lg px-4 py-2 focus:outline-none focus:border-electric-blue/50 w-56"
          >
            {servers.length === 0 && <option value="">No servers available</option>}
            {servers.map((server) => (
              <option key={server.id} value={server.id}>
                {server.name} ({server.hostName})
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div role="alert" className="mb-6 bg-red-500/10 border border-red-500/20 text-red-400 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}

      <div className="space-y-6">
        <MetricsChart data={metrics} isLoading={isLoading} />

        <div className="glass-card overflow-hidden mt-8">
          <div className="px-6 py-4 border-b border-white/5 bg-white/[0.02] flex justify-between items-center">
            <h3 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
              <span className="text-electric-cyan">📊</span> Raw Telemetry Log
            </h3>
            <span className="text-xs font-mono text-slate-500 bg-navy-900 px-2 py-1 rounded border border-white/5">
              {metrics.length} Data Points
            </span>
          </div>

          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-navy-800/90 backdrop-blur-md z-10">
                <tr className="border-b border-white/5">
                  <th className="py-3 px-6 font-semibold text-slate-300 text-sm">Timestamp</th>
                  <th className="py-3 px-6 font-semibold text-slate-300 text-sm">CPU</th>
                  <th className="py-3 px-6 font-semibold text-slate-300 text-sm">Memory</th>
                  <th className="py-3 px-6 font-semibold text-slate-300 text-sm">Disk</th>
                  <th className="py-3 px-6 font-semibold text-slate-300 text-sm">Network</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {newestFirst.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No telemetry data found for this server.
                    </td>
                  </tr>
                ) : (
                  newestFirst.map((m) => (
                    <tr key={m.id} className="hover:bg-white/[0.02] transition-colors font-mono text-sm">
                      <td className="py-3 px-6 text-slate-400">
                        {new Date(m.timestamp).toLocaleString([], {
                          hour12: false,
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </td>
                      <td className={`py-3 px-6 ${tone(m.cpuUsage, CRITICAL_AT.cpu)}`}>{m.cpuUsage.toFixed(2)}%</td>
                      <td className={`py-3 px-6 ${tone(m.memoryUsage, CRITICAL_AT.memory)}`}>{m.memoryUsage.toFixed(2)}%</td>
                      <td className={`py-3 px-6 ${tone(m.diskUsage, CRITICAL_AT.disk)}`}>{m.diskUsage.toFixed(2)}%</td>
                      <td className={`py-3 px-6 ${tone(m.networkUsage, CRITICAL_AT.network)}`}>{m.networkUsage.toFixed(2)}%</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
