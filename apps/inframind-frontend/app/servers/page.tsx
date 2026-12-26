"use client";

import { useState, useEffect, useMemo } from "react";
import DashboardLayout from "../components/DashboardLayout";
import { AlertLimitsForm } from "../components/AlertLimitsForm";
import { Field, FormError } from "../components/AuthForm";
import {
  api,
  errorMessage,
  type AgentKey,
  type Server,
  type ServerStatus,
} from "../lib/api";
import { useAuth } from "../lib/auth";
import { BACKEND_PUBLIC_URL, useSocketEvent } from "../lib/socket";
import { formatTimeAgo, SERVER_STATUS } from "../lib/status";

export default function ServersPage() {
  return (
    <DashboardLayout>
      <ServerInventory />
    </DashboardLayout>
  );
}

const byName = (a: Server, b: Server) => a.name.localeCompare(b.name);

function ServerInventory() {
  const { can } = useAuth();
  const canEdit = can("MEMBER");

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [servers, setServers] = useState<Server[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<ServerStatus | "all">("all");
  const [isAdding, setIsAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<AgentKey | null>(null);
  const [limitsFor, setLimitsFor] = useState<Server | null>(null);

  useEffect(() => {
    api
      .getServers()
      .then(setServers)
      .catch((err) => setLoadError(errorMessage(err)))
      .finally(() => setIsLoading(false));
  }, []);

  /** Replaces a server, keeping its latest metric (updates don't carry it). */
  const upsert = (updated: Server) =>
    setServers((prev) => {
      const existing = prev.find((s) => s.id === updated.id);
      const merged = { ...updated, metrics: updated.metrics ?? existing?.metrics };
      return existing
        ? prev.map((s) => (s.id === updated.id ? merged : s))
        : [...prev, merged].sort(byName);
    });

  useSocketEvent("server_updated", upsert);
  useSocketEvent("server_deleted", (id) => {
    setServers((prev) => prev.filter((s) => s.id !== id));
  });
  useSocketEvent("new_metric", (metric) => {
    setServers((prev) =>
      prev.map((s) =>
        s.id === metric.serverId
          ? {
              ...s,
              metrics: [metric],
              // Agent readings also mean the agent was just seen.
              lastSeenAt: s.agentKeyPrefix ? metric.timestamp : s.lastSeenAt,
            }
          : s,
      ),
    );
  });

  const run = async (id: string, action: () => Promise<void>) => {
    setBusyId(id);
    setActionError(null);
    try {
      await action();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const connectAgent = (server: Server) => {
    if (
      server.agentKeyPrefix &&
      !window.confirm(
        `Create a new key for ${server.name}? The agent using ${server.agentKeyPrefix}… will stop being accepted.`,
      )
    )
      return;
    run(server.id, async () => {
      const key = await api.createAgentKey(server.id);
      upsert(key.server);
      setNewKey(key);
    });
  };

  const revokeKey = (server: Server) => {
    if (!window.confirm(`Revoke the agent key for ${server.name}? Its agent will stop reporting.`)) return;
    run(server.id, async () => {
      upsert(await api.revokeAgentKey(server.id));
      if (newKey?.server.id === server.id) setNewKey(null);
    });
  };

  const remove = (server: Server) => {
    if (!window.confirm(`Delete ${server.name} with all its metrics and alerts? This cannot be undone.`)) return;
    run(server.id, async () => {
      await api.deleteServer(server.id);
      setServers((prev) => prev.filter((s) => s.id !== server.id));
      if (newKey?.server.id === server.id) setNewKey(null);
      if (limitsFor?.id === server.id) setLimitsFor(null);
    });
  };

  const filteredServers = useMemo(() => {
    const term = searchTerm.toLowerCase();
    return servers.filter(
      (server) =>
        (server.name.toLowerCase().includes(term) ||
          server.hostName.toLowerCase().includes(term)) &&
        (statusFilter === "all" || server.status === statusFilter),
    );
  }, [servers, searchTerm, statusFilter]);

  const columns = canEdit ? 7 : 6;

  return (
    <>
      <div className="mb-8 flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white mb-2">Server Inventory</h1>
          <p className="text-slate-400">
            Track your infrastructure. Connect an agent to a server to stream its real usage.
          </p>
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
          {canEdit && !isAdding && (
            <button
              onClick={() => setIsAdding(true)}
              className="bg-electric-blue/20 hover:bg-electric-blue/30 text-electric-blue border border-electric-blue/50 font-medium px-4 py-2 rounded-lg transition-colors text-sm whitespace-nowrap"
            >
              + Add Server
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="mb-6">
          <FormError message={actionError} />
        </div>
      )}

      {isAdding && (
        <NewServerForm
          onCancel={() => setIsAdding(false)}
          onCreated={(server) => {
            upsert(server);
            setIsAdding(false);
          }}
        />
      )}

      {limitsFor && (
        <AlertLimitsForm key={limitsFor.id} server={limitsFor} onClose={() => setLimitsFor(null)} />
      )}

      {newKey && <AgentKeyPanel agentKey={newKey} onClose={() => setNewKey(null)} />}

      <div className="glass-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/5 bg-white/[0.02]">
                <th className="py-4 px-3 font-semibold text-slate-300 text-sm">Server Name</th>
                <th className="py-4 px-3 font-semibold text-slate-300 text-sm">Host</th>
                <th className="py-4 px-3 font-semibold text-slate-300 text-sm">Status</th>
                <th className="py-4 px-3 font-semibold text-slate-300 text-sm">Agent</th>
                <th className="py-4 px-3 font-semibold text-slate-300 text-sm">CPU</th>
                <th className="py-4 px-3 font-semibold text-slate-300 text-sm">Memory</th>
                {canEdit && <th className="py-4 px-3" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {isLoading ? (
                <tr>
                  <td colSpan={columns} className="py-10 text-center text-slate-500">Loading servers...</td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td colSpan={columns} className="py-10 text-center text-red-400">
                    Couldn&apos;t load servers: {loadError}
                  </td>
                </tr>
              ) : filteredServers.length === 0 ? (
                <tr>
                  <td colSpan={columns} className="py-10 text-center text-slate-500">
                    {servers.length === 0
                      ? "No servers yet. Add one, then connect its agent."
                      : "No servers found matching your criteria."}
                  </td>
                </tr>
              ) : (
                filteredServers.map((server) => {
                  const status = SERVER_STATUS[server.status];
                  const latest = server.metrics?.[0];
                  const busy = busyId === server.id;

                  return (
                    <tr key={server.id} className="hover:bg-white/[0.02] transition-colors group">
                      <td className="py-4 px-3">
                        <div className="font-medium text-slate-200 whitespace-nowrap group-hover:text-electric-blue transition-colors">
                          {server.name}
                        </div>
                      </td>
                      <td className="py-4 px-3 text-slate-400 font-mono text-sm">{server.hostName}</td>
                      <td className="py-4 px-3">
                        <div className={`inline-flex px-2.5 py-1 rounded-full text-xs font-medium border items-center gap-1.5 ${status.badge}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`}></span>
                          {status.label}
                        </div>
                      </td>
                      <td className="py-4 px-3">
                        <AgentState server={server} />
                      </td>
                      <td className="py-4 px-3 text-slate-300">
                        {latest ? <UsageBar value={latest.cpuUsage} color="bg-electric-blue" /> : "—"}
                      </td>
                      <td className="py-4 px-3 text-slate-300">
                        {latest ? <UsageBar value={latest.memoryUsage} color="bg-electric-cyan" /> : "—"}
                      </td>
                      {canEdit && (
                        <td className="py-4 px-3">
                          <div className="flex min-w-60 flex-wrap justify-end gap-2 whitespace-nowrap">
                            <RowButton onClick={() => connectAgent(server)} disabled={busy}>
                              {server.agentKeyPrefix ? "New key" : "Connect agent"}
                            </RowButton>
                            <RowButton onClick={() => setLimitsFor(server)} disabled={busy}>
                              Alert limits
                            </RowButton>
                            {server.agentKeyPrefix && (
                              <RowButton onClick={() => revokeKey(server)} disabled={busy} danger>
                                Revoke
                              </RowButton>
                            )}
                            <RowButton onClick={() => remove(server)} disabled={busy} danger>
                              Delete
                            </RowButton>
                          </div>
                        </td>
                      )}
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

function AgentState({ server }: { server: Server }) {
  if (!server.agentKeyPrefix) {
    return <span className="text-sm text-slate-500 whitespace-nowrap">Not connected</span>;
  }
  return (
    <div className="text-sm whitespace-nowrap">
      <p className={server.lastSeenAt ? "text-slate-300" : "text-amber-400"}>
        {server.lastSeenAt ? `Reported ${formatTimeAgo(server.lastSeenAt).toLowerCase()}` : "Waiting for first report"}
      </p>
      <p className="text-xs text-slate-500 font-mono">{server.agentKeyPrefix}…</p>
    </div>
  );
}

function RowButton({
  danger,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { danger?: boolean }) {
  return (
    <button
      {...props}
      className={`text-sm font-medium px-3 py-1.5 rounded-lg border transition-colors disabled:opacity-50 ${
        danger
          ? "border-red-500/30 text-red-400 hover:bg-red-500/10"
          : "border-white/10 text-slate-300 hover:bg-white/5"
      }`}
    />
  );
}

function NewServerForm({
  onCreated,
  onCancel,
}: {
  onCreated: (server: Server) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [hostName, setHostName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onCreated(await api.createServer({ name: name.trim(), hostName: hostName.trim(), status: "ONLINE" }));
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="glass-card mb-6 p-5 space-y-4">
      <h3 className="font-medium text-slate-200">New server</h3>
      <FormError message={error} />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Field label="Name" required placeholder="web-prod-01" value={name} onChange={(e) => setName(e.target.value)} />
        <Field
          label="Host"
          required
          placeholder="10.0.1.10 or web-01.example.com"
          value={hostName}
          onChange={(e) => setHostName(e.target.value)}
        />
      </div>
      <div className="flex gap-3 justify-end">
        <button type="button" onClick={onCancel} className="text-slate-400 hover:text-white px-4 py-2 text-sm font-medium">
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy}
          className="bg-electric-blue hover:bg-blue-500 text-white px-5 py-2 text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
        >
          {busy ? "Adding..." : "Add server"}
        </button>
      </div>
    </form>
  );
}

/** Works on Ubuntu 22.04 and 24.04 and Debian 12; agent/install.sh suggests the same. */
const INSTALL_NODE =
  "curl -fsSL https://deb.nodesource.com/setup_24.x | sudo bash -\n" +
  "sudo apt-get install -y nodejs";

/** Shows a new agent key once, with the command that installs the agent. */
function AgentKeyPanel({ agentKey, onClose }: { agentKey: AgentKey; onClose: () => void }) {
  const [connected, setConnected] = useState(false);
  useSocketEvent("new_metric", (metric) => {
    if (metric.serverId === agentKey.server.id) setConnected(true);
  });

  const install =
    `curl -fsSL ${BACKEND_PUBLIC_URL}/install.sh | \\\n` +
    `  sudo INFRAMIND_URL=${BACKEND_PUBLIC_URL} \\\n` +
    `  INFRAMIND_AGENT_KEY=${agentKey.key} sh`;
  const manual =
    `curl -fsSL ${BACKEND_PUBLIC_URL}/agent.mjs -o inframind-agent.mjs\n` +
    `INFRAMIND_URL=${BACKEND_PUBLIC_URL} \\\n` +
    `  INFRAMIND_AGENT_KEY=${agentKey.key} \\\n` +
    `  node inframind-agent.mjs`;

  return (
    <section aria-label="New agent key" className="glass-card mb-6 p-5 border border-electric-blue/30 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-medium text-slate-200">Connect {agentKey.server.name}</h3>
          <p className="text-sm text-amber-400 mt-1">
            Copy the command now: its key won&apos;t be shown again. Anyone with it can send readings
            for this server.
          </p>
        </div>
        <button onClick={onClose} className="text-slate-400 hover:text-white text-sm font-medium">
          Done
        </button>
      </div>

      <div className="space-y-2">
        <p className="text-sm text-slate-400">
          Run this on the server. It needs Linux with systemd and Node.js 18.15 or newer, sends a
          test reading, then keeps the agent running after reboots.
        </p>
        <CommandBlock testId="agent-command" command={install} />
      </div>

      <details className="text-sm text-slate-400">
        <summary className="cursor-pointer text-slate-300">
          Node.js missing or too old? Install it first
        </summary>
        <div className="mt-2 space-y-2">
          <p>
            For Ubuntu and Debian. On other systems, see{" "}
            <a
              href="https://nodejs.org/en/download"
              target="_blank"
              rel="noreferrer"
              className="text-electric-blue hover:underline"
            >
              nodejs.org
            </a>
            . Don&apos;t use nvm: it installs Node.js for one user, and the agent&apos;s service
            can&apos;t use that.
          </p>
          <CommandBlock testId="node-command" command={INSTALL_NODE} />
        </div>
      </details>

      <details className="text-sm text-slate-400">
        <summary className="cursor-pointer text-slate-300">
          No systemd, or just trying it out? Run it by hand
        </summary>
        <div className="mt-2 space-y-2">
          <p>This runs until you close the terminal.</p>
          <CommandBlock testId="agent-command-manual" command={manual} />
        </div>
      </details>

      <p role="status" className={`text-sm ${connected ? "text-emerald-400" : "text-slate-500"}`}>
        {connected
          ? "Connected: readings are arriving."
          : "Waiting for the first reading…"}
      </p>
    </section>
  );
}

function CommandBlock({ command, testId }: { command: string; testId: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(command);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="space-y-2">
      <pre
        data-testid={testId}
        className="bg-navy-900 border border-white/10 rounded-lg p-4 text-sm text-slate-200 font-mono overflow-x-auto"
      >
        {command}
      </pre>
      <button
        onClick={copy}
        className="bg-electric-blue hover:bg-blue-500 text-white px-4 py-2 text-sm font-medium rounded-lg transition-colors"
      >
        {copied ? "Copied" : "Copy command"}
      </button>
    </div>
  );
}

function UsageBar({ value, color }: { value: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-14">{value.toFixed(1)}%</span>
      <div className="hidden min-[1400px]:block w-14 h-1.5 bg-navy-900 rounded-full overflow-hidden">
        <div className={`h-full ${color}`} style={{ width: `${Math.min(value, 100)}%` }}></div>
      </div>
    </div>
  );
}
