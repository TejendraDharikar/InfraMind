"use client";

import { useState, useEffect, useMemo } from "react";
import { DEFAULT_ALERT_LIMITS } from "@inframind/contract";
import DashboardLayout from "../../components/DashboardLayout";
import MetricsChart from "../../components/MetricsChart";
import {
  api,
  errorMessage,
  type AlertLimits,
  type Metric,
  type MetricHistory,
  type MetricHistoryRange,
  type Server,
} from "../../lib/api";
import { historyPoints, METRICS, type ChartPoint } from "../../lib/metrics";
import { useSocketEvent } from "../../lib/socket";

const MAX_POINTS = 24;

type View = "live" | MetricHistoryRange;

const VIEWS: { value: View; label: string; caption?: string }[] = [
  { value: "live", label: "Live" },
  { value: "1h", label: "1 hour", caption: "Average per 2 minutes" },
  { value: "24h", label: "24 hours", caption: "Average per 15 minutes" },
  { value: "7d", label: "7 days", caption: "Average per 2 hours" },
  { value: "30d", label: "30 days", caption: "Average per 8 hours" },
];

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
  const [limits, setLimits] = useState<AlertLimits>(DEFAULT_ALERT_LIMITS);
  const [view, setView] = useState<View>("live");
  /** The last history loaded, and which server it belongs to. */
  const [history, setHistory] = useState<(MetricHistory & { serverId: string }) | null>(null);

  useEffect(() => {
    api
      .getServers()
      .then((data) => {
        setServers(data);
        // The dashboard links here with the server to show.
        const wanted = new URLSearchParams(window.location.search).get("server");
        const first =
          data.find((server) => server.id === wanted) ??
          data.find((server) => server.metrics?.length) ??
          data[0];
        if (first) setSelectedServerId(first.id);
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

  // Only used to highlight high values, so the defaults will do if this fails.
  useEffect(() => {
    if (!selectedServerId) return;
    let cancelled = false;
    setLimits(DEFAULT_ALERT_LIMITS);
    api
      .getAlertLimits(selectedServerId)
      .then((loaded) => {
        if (!cancelled) setLimits(loaded.limits);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [selectedServerId]);

  // A history is loaded when chosen, then again each time a step has passed.
  useEffect(() => {
    if (!selectedServerId || view === "live") return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = () => {
      api
        .getMetricHistory(selectedServerId, view)
        .then((loaded) => {
          if (cancelled) return;
          setError(null);
          setHistory({ ...loaded, serverId: selectedServerId });
          timer = setTimeout(load, loaded.stepSeconds * 1000);
        })
        .catch((err) => {
          if (!cancelled) setError(errorMessage(err));
        });
    };
    load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [selectedServerId, view]);

  useSocketEvent("new_metric", (metric) => {
    if (metric.serverId === selectedServerId) {
      setMetrics((prev) => [...prev, metric].slice(-MAX_POINTS));
    }
  });

  const isLive = view === "live";
  const past = useMemo(() => (history ? historyPoints(history) : []), [history]);
  // While another range loads, the previous one stays on screen, dimmed. A
  // different server's history is never shown.
  const ownHistory = history?.serverId === selectedServerId;
  const isStale = !isLive && ownHistory && history?.range !== view;
  const points: ChartPoint[] = isLive ? metrics : ownHistory ? past : [];
  const chartLoading = isLoading || (!isLive && !ownHistory && !error && selectedServerId !== "");

  const newestFirst = points
    .filter((point) => point.cpuUsage !== null)
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  const tone = (value: number, limit: number) => (value >= limit ? "text-red-400" : "text-slate-300");

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white mb-2">Metrics Explorer</h1>
        <p className="text-slate-400">See how a server is doing now, and how it did over the last month.</p>
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Time range" className="flex w-full sm:w-auto rounded-lg border border-white/10 bg-navy-800 p-1">
          {VIEWS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={view === value}
              onClick={() => setView(value)}
              className={`flex-1 whitespace-nowrap rounded-md px-1 sm:px-3 py-1.5 text-xs sm:text-sm transition-colors ${
                view === value ? "bg-electric-blue text-white" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <select
          aria-label="Server"
          value={selectedServerId}
          onChange={(e) => setSelectedServerId(e.target.value)}
          disabled={isLoading || servers.length === 0}
          className="bg-navy-800 border border-white/10 text-slate-200 text-sm rounded-lg px-4 py-2.5 focus:outline-none focus:border-electric-blue/50 w-full sm:w-64"
        >
          {servers.length === 0 && <option value="">No servers available</option>}
          {servers.map((server) => (
            <option key={server.id} value={server.id}>
              {server.name} ({server.hostName})
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div role="alert" className="mb-6 bg-red-500/10 border border-red-500/20 text-red-400 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}

      <div className={`space-y-6 transition-opacity ${isStale ? "opacity-50" : ""}`} aria-busy={isStale || chartLoading}>
        <MetricsChart
          data={points}
          isLoading={chartLoading}
          caption={VIEWS.find(({ value }) => value === view)?.caption}
        />

        <div className="glass-card overflow-hidden mt-8">
          <div className="px-4 sm:px-6 py-4 border-b border-white/5 bg-white/[0.02] flex justify-between items-center">
            <h3 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
              <span className="text-electric-cyan">📊</span> {isLive ? "Latest readings" : "Average and peak"}
            </h3>
            <span className="text-xs font-mono text-slate-500 bg-navy-900 px-2 py-1 rounded border border-white/5">
              {newestFirst.length} {isLive ? "readings" : "steps"}
            </span>
          </div>

          {newestFirst.length === 0 ? (
            <p className="px-4 py-8 text-center text-slate-500">
              {chartLoading ? "Loading…" : isLive ? "No readings from this server yet." : "No readings from this server in this period."}
            </p>
          ) : (
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-navy-800/90 backdrop-blur-md z-10">
                <tr className="border-b border-white/5">
                  <th className="py-3 px-4 sm:px-6 font-semibold text-slate-300 text-sm">Timestamp</th>
                  {METRICS.map(({ key, label, color }) => (
                    <th key={key} className="py-3 px-4 sm:px-6 font-semibold text-slate-300 text-sm whitespace-nowrap">
                      <span
                        aria-hidden
                        className="mr-2 inline-block h-0.5 w-4 align-middle"
                        style={{ backgroundColor: color }}
                      />
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {newestFirst.map((m) => (
                    <tr key={m.timestamp} className="hover:bg-white/[0.02] transition-colors font-mono text-sm">
                      <td className="py-3 px-4 sm:px-6 text-slate-400 whitespace-nowrap">
                        {new Date(m.timestamp).toLocaleString([], {
                          hour12: false,
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </td>
                      {METRICS.map(({ key, type }) => {
                        const criticalAt = limits[type]?.critical ?? Infinity;
                        const value = m[key] ?? 0;
                        const peak = m.peak?.[key];
                        return (
                          <td key={key} className={`py-3 px-4 sm:px-6 whitespace-nowrap ${tone(value, criticalAt)}`}>
                            {value.toFixed(1)}%
                            {peak !== undefined && (
                              <span className={`ml-2 text-xs ${peak >= criticalAt ? "text-red-400" : "text-slate-500"}`}>
                                peak {peak.toFixed(1)}%
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </div>
      </div>
    </>
  );
}
