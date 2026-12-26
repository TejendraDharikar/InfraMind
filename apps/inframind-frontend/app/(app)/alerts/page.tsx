"use client";

import { useState, useEffect, useMemo } from "react";
import DashboardLayout from "../../components/DashboardLayout";
import {
  api,
  errorMessage,
  type Alert,
  type AlertSeverity,
  type AlertStatus,
} from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useSocketEvent } from "../../lib/socket";
import { ALERT_STATUS, alertStyle, SEVERITY } from "../../lib/status";

export default function AlertsPage() {
  return (
    <DashboardLayout>
      <AlertCenter />
    </DashboardLayout>
  );
}

function AlertCenter() {
  const { can } = useAuth();
  const canAct = can("MEMBER"); // VIEWER is read-only

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [statusFilter, setStatusFilter] = useState<AlertStatus | "all">("all");
  const [severityFilter, setSeverityFilter] = useState<AlertSeverity | "all">("all");
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    api
      .getAlerts({ limit: 500 })
      .then(setAlerts)
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setIsLoading(false));
  }, []);

  const upsert = (alert: Alert) =>
    setAlerts((prev) =>
      prev.some((a) => a.id === alert.id)
        ? prev.map((a) => (a.id === alert.id ? { ...a, ...alert } : a))
        : [alert, ...prev],
    );

  useSocketEvent("new_alert", upsert);
  useSocketEvent("alert_updated", upsert);
  useSocketEvent("alert_deleted", (id) =>
    setAlerts((prev) => prev.filter((a) => a.id !== id)),
  );

  const setStatus = async (id: string, status: AlertStatus) => {
    setBusyId(id);
    setError(null);
    try {
      upsert(await api.updateAlert(id, { status }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const filteredAlerts = useMemo(
    () =>
      alerts.filter(
        (alert) =>
          (statusFilter === "all" || alert.status === statusFilter) &&
          (severityFilter === "all" || alert.severity === severityFilter),
      ),
    [alerts, statusFilter, severityFilter],
  );

  return (
    <>
      <div className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white mb-2">Alerts & Incidents</h1>
          <p className="text-slate-400">Manage and resolve system anomalies and notifications.</p>
        </div>

        <div className="grid grid-cols-2 gap-3 md:flex">
          <select
            aria-label="Severity"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value as AlertSeverity | "all")}
            className="min-w-0 bg-navy-800 border border-white/10 text-slate-200 text-sm rounded-lg px-4 py-2 focus:outline-none focus:border-electric-blue/50"
          >
            <option value="all">All Severities</option>
            {(Object.keys(SEVERITY) as AlertSeverity[]).map((severity) => (
              <option key={severity} value={severity}>
                {SEVERITY[severity].label}
              </option>
            ))}
          </select>
          <select
            aria-label="Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as AlertStatus | "all")}
            className="min-w-0 bg-navy-800 border border-white/10 text-slate-200 text-sm rounded-lg px-4 py-2 focus:outline-none focus:border-electric-blue/50"
          >
            <option value="all">All Statuses</option>
            {(Object.keys(ALERT_STATUS) as AlertStatus[]).map((status) => (
              <option key={status} value={status}>
                {ALERT_STATUS[status].label}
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

      <div className="space-y-4">
        {isLoading ? (
          <div className="text-center py-10 text-slate-500">Loading alerts...</div>
        ) : filteredAlerts.length === 0 ? (
          <div className="glass-card flex flex-col items-center justify-center text-slate-500 p-12 text-center">
            <span className="text-5xl mb-4">✨</span>
            <p className="text-xl font-semibold text-slate-300">All clear!</p>
            <p className="mt-2">No alerts match your current filters.</p>
          </div>
        ) : (
          filteredAlerts.map((alert) => {
            const style = alertStyle(alert);
            const status = ALERT_STATUS[alert.status];
            const isResolved = alert.status === "RESOLVED";
            const busy = busyId === alert.id;

            return (
              <div
                key={alert.id}
                className={`glass-card p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center gap-4 sm:gap-5 transition-all ${isResolved ? "opacity-60" : ""}`}
              >
                <div className={`hidden sm:flex w-12 h-12 shrink-0 rounded-xl border ${style.bg} ${style.border} items-center justify-center text-2xl`}>
                  {style.icon}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-3 mb-1">
                    <span className={`text-xs font-bold px-2 py-0.5 rounded border ${style.bg} ${style.border} ${style.color} uppercase tracking-wider`}>
                      {alert.type}
                    </span>
                    <span className={`text-xs font-medium px-2 py-0.5 rounded border ${status.badge}`}>
                      {status.label}
                    </span>
                    <span className="text-slate-400 text-xs">
                      {new Date(alert.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className={`sm:text-lg break-words ${isResolved ? "text-slate-300 line-through" : "text-slate-100 font-medium"}`}>
                    {alert.message}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 lg:shrink-0">
                  <span className="w-full sm:w-auto min-w-0 break-words text-sm font-mono text-slate-400 bg-navy-900 px-3 py-1.5 rounded-lg border border-white/5">
                    {alert.server?.name ?? alert.serverId}
                  </span>

                  {canAct && alert.status === "OPEN" && (
                    <button
                      onClick={() => setStatus(alert.id, "ACKNOWLEDGED")}
                      disabled={busy}
                      className="border border-amber-500/30 text-amber-400 hover:bg-amber-500/10 font-medium px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
                    >
                      Acknowledge
                    </button>
                  )}
                  {canAct && !isResolved && (
                    <button
                      onClick={() => setStatus(alert.id, "RESOLVED")}
                      disabled={busy}
                      className="bg-emerald-500 hover:bg-emerald-400 text-navy-900 font-semibold px-4 py-2 rounded-lg transition-colors shadow-[0_0_15px_rgba(16,185,129,0.3)] disabled:opacity-50"
                    >
                      {busy ? "Saving..." : "Resolve"}
                    </button>
                  )}
                  {canAct && isResolved && (
                    <button
                      onClick={() => setStatus(alert.id, "OPEN")}
                      disabled={busy}
                      className="text-slate-400 hover:text-white text-sm font-medium px-3 py-2 transition-colors disabled:opacity-50"
                    >
                      Reopen
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </>
  );
}
