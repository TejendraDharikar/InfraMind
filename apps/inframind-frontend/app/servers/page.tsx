"use client";

import { useState, useEffect, useMemo } from "react";
import DashboardLayout from "../components/DashboardLayout";
import { api, errorMessage, type Server, type ServerStatus } from "../lib/api";
import { useSocketEvent } from "../lib/socket";
import { SERVER_STATUS } from "../lib/status";

export default function ServersPage() {
  return (
    <DashboardLayout>
      <ServerInventory />
    </DashboardLayout>
  );
}

function ServerInventory() {
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [servers, setServers] = useState<Server[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<ServerStatus | "all">("all");

  useEffect(() => {
    api
      .getServers()
      .then(setServers)
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setIsLoading(false));
  }, []);

  useSocketEvent("server_updated", (updated) => {
    setServers((prev) =>
      prev.map((s) => (s.id === updated.id ? { ...updated, metrics: s.metrics } : s)),
    );
  });
  useSocketEvent("server_deleted", (id) => {
    setServers((prev) => prev.filter((s) => s.id !== id));
  });
  useSocketEvent("new_metric", (metric) => {
    setServers((prev) =>
      prev.map((s) => (s.id === metric.serverId ? { ...s, metrics: [metric] } : s)),
    );
  });

  const filteredServers = useMemo(() => {
    const term = searchTerm.toLowerCase();
    return servers.filter(
      (server) =>
        (server.name.toLowerCase().includes(term) ||
          server.hostName.toLowerCase().includes(term)) &&
        (statusFilter === "all" || server.status === statusFilter),
    );
  }, [servers, searchTerm, statusFilter]);

  return (
    <>
      <div className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white mb-2">Server Inventory</h1>
          <p className="text-slate-400">View and manage all your tracked infrastructure.</p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">🔍</span>
            <input
              type="text"
              placeholder="Search servers..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full sm:w-64 bg-navy-800 border border-white/10 rounded-lg py-2 pl-10 pr-4 text-sm text-slate-200 focus:outline-none focus:border-electric-blue/50 focus:ring-1 focus:ring-electric-blue/50 transition-all"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as ServerStatus | "all")}
            className="bg-navy-800 border border-white/10 text-slate-200 text-sm rounded-lg px-4 py-2 focus:outline-none focus:border-electric-blue/50 focus:ring-1 focus:ring-electric-blue/50"
          >
            <option value="all">All Statuses</option>
            {(Object.keys(SERVER_STATUS) as ServerStatus[]).map((status) => (
              <option key={status} value={status}>
                {SERVER_STATUS[status].label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="glass-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/5 bg-white/[0.02]">
                <th className="py-4 px-6 font-semibold text-slate-300 text-sm">Server Name</th>
                <th className="py-4 px-6 font-semibold text-slate-300 text-sm">Host</th>
                <th className="py-4 px-6 font-semibold text-slate-300 text-sm">Status</th>
                <th className="py-4 px-6 font-semibold text-slate-300 text-sm">CPU</th>
                <th className="py-4 px-6 font-semibold text-slate-300 text-sm">Memory</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">Loading servers...</td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-red-400">
                    Couldn&apos;t load servers: {error}
                  </td>
                </tr>
              ) : filteredServers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    No servers found matching your criteria.
                  </td>
                </tr>
              ) : (
                filteredServers.map((server) => {
                  const status = SERVER_STATUS[server.status];
                  const latest = server.metrics?.[0];

                  return (
                    <tr key={server.id} className="hover:bg-white/[0.02] transition-colors group">
                      <td className="py-4 px-6">
                        <div className="font-medium text-slate-200 group-hover:text-electric-blue transition-colors">
                          {server.name}
                        </div>
                      </td>
                      <td className="py-4 px-6 text-slate-400 font-mono text-sm">{server.hostName}</td>
                      <td className="py-4 px-6">
                        <div className={`inline-flex px-2.5 py-1 rounded-full text-xs font-medium border items-center gap-1.5 ${status.badge}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`}></span>
                          {status.label}
                        </div>
                      </td>
                      <td className="py-4 px-6 text-slate-300">
                        {latest ? <UsageBar value={latest.cpuUsage} color="bg-electric-blue" /> : "—"}
                      </td>
                      <td className="py-4 px-6 text-slate-300">
                        {latest ? <UsageBar value={latest.memoryUsage} color="bg-electric-cyan" /> : "—"}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

function UsageBar({ value, color }: { value: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-12">{value.toFixed(1)}%</span>
      <div className="w-24 h-1.5 bg-navy-900 rounded-full overflow-hidden">
        <div className={`h-full ${color}`} style={{ width: `${Math.min(value, 100)}%` }}></div>
      </div>
    </div>
  );
}
