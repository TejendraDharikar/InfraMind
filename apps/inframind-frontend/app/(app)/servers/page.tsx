"use client";

import { useCallback, useState, useEffect, useMemo, useRef } from "react";
import DashboardLayout from "../../components/DashboardLayout";
import { AlertLimitsForm } from "../../components/AlertLimitsForm";
import { AgentKeyPanel } from "../../components/AgentKeyPanel";
import { FormError, RowButton } from "../../components/AuthForm";
import { ProjectsPanel } from "../../components/ProjectsPanel";
import { ServerForm } from "../../components/ServerForm";
import {
  api,
  errorMessage,
  type AgentKey,
  type Project,
  type Server,
  type ServerStatus,
} from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useSocketEvent } from "../../lib/socket";
import { formatTimeAgo, SERVER_STATUS } from "../../lib/status";

export default function ServersPage() {
  return (
    <DashboardLayout>
      <ServerInventory />
    </DashboardLayout>
  );
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
/** The project filter's value for servers without one. */
const NO_PROJECT = "none";
const filterClass =
  "min-w-0 bg-navy-800 border border-white/10 text-slate-200 text-sm rounded-lg px-4 py-2 focus:outline-none focus:border-electric-blue/50 focus:ring-1 focus:ring-electric-blue/50";

function ServerInventory() {
  const { can } = useAuth();
  const canEdit = can("MEMBER");

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [servers, setServers] = useState<Server[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<ServerStatus | "all">("all");
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectFilter, setProjectFilter] = useState("all");
  const [showProjects, setShowProjects] = useState(false);
  /** The server being edited, or "new" while adding one. */
  const [editing, setEditing] = useState<Server | "new" | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<AgentKey | null>(null);
  const [limitsFor, setLimitsFor] = useState<Server | null>(null);

  useEffect(() => {
    Promise.all([api.getServers(), api.getProjects()])
      .then(([loadedServers, loadedProjects]) => {
        setServers(loadedServers);
        setProjects(loadedProjects.sort(byName));
      })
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

  const saveProject = useCallback(
    (saved: Project) =>
      setProjects((prev) => [...prev.filter((p) => p.id !== saved.id), saved].sort(byName)),
    [],
  );

  // Someone else can put a server in a project made after this page loaded.
  const askedFor = useRef(new Set<string>());
  useEffect(() => {
    const unknown = servers
      .flatMap((s) => s.projectId ?? [])
      .filter((id) => !projects.some((p) => p.id === id) && !askedFor.current.has(id));
    if (unknown.length === 0) return;
    unknown.forEach((id) => askedFor.current.add(id));
    api
      .getProjects()
      .then((loaded) => setProjects(loaded.sort(byName)))
      .catch(() => undefined);
  }, [servers, projects]);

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
      if (editing !== "new" && editing?.id === server.id) setEditing(null);
    });
  };

  const projectRemoved = (id: string) => {
    askedFor.current.add(id);
    setProjects((prev) => prev.filter((p) => p.id !== id));
    setServers((prev) => prev.map((s) => (s.projectId === id ? { ...s, projectId: null } : s)));
    if (projectFilter === id) setProjectFilter("all");
  };

  const projectName = (server: Server) =>
    projects.find((p) => p.id === server.projectId)?.name;

  const filteredServers = useMemo(() => {
    const term = searchTerm.toLowerCase();
    return servers.filter(
      (server) =>
        (server.name.toLowerCase().includes(term) ||
          server.hostName.toLowerCase().includes(term)) &&
        (statusFilter === "all" || server.status === statusFilter) &&
        (projectFilter === "all" || (server.projectId ?? NO_PROJECT) === projectFilter),
    );
  }, [servers, searchTerm, statusFilter, projectFilter]);

  /** Shown in place of the servers when there are none to show. */
  const notice = isLoading ? (
    "Loading servers..."
  ) : loadError ? (
    <span className="text-red-400">Couldn&apos;t load servers: {loadError}</span>
  ) : filteredServers.length > 0 ? null : servers.length > 0 ? (
    "No servers found matching your criteria."
  ) : canEdit ? (
    "No servers yet. Add one, then connect its agent."
  ) : (
    "No servers yet."
  );

  const actions = (server: Server) => {
    const busy = busyId === server.id;
    return (
      <>
        <RowButton onClick={() => setEditing(server)} disabled={busy}>
          Edit
        </RowButton>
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
      </>
    );
  };

  return (
    <>
      <div className="mb-8 flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white mb-2">Server Inventory</h1>
          <p className="text-slate-400">
            Track your infrastructure. Connect an agent to a server to stream its real usage.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap xl:justify-end gap-3">
          <div className="relative col-span-2">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">🔍</span>
            <input
              type="search"
              aria-label="Search servers"
              placeholder="Search servers..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full sm:w-56 bg-navy-800 border border-white/10 rounded-lg py-2 pl-10 pr-4 text-sm text-slate-200 focus:outline-none focus:border-electric-blue/50 focus:ring-1 focus:ring-electric-blue/50 transition-all"
            />
          </div>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as ServerStatus | "all")}
            className={`${filterClass} ${projects.length > 0 ? "" : "col-span-2"}`}
          >
            <option value="all">All statuses</option>
            {(Object.keys(SERVER_STATUS) as ServerStatus[]).map((status) => (
              <option key={status} value={status}>
                {SERVER_STATUS[status].label}
              </option>
            ))}
          </select>
          {projects.length > 0 && (
            <select
              aria-label="Filter by project"
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className={`${filterClass} sm:max-w-48`}
            >
              <option value="all">All projects</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
              <option value={NO_PROJECT}>No project</option>
            </select>
          )}
          {canEdit && (
            <>
              <button
                onClick={() => setShowProjects((shown) => !shown)}
                aria-expanded={showProjects}
                className="border border-white/10 text-slate-300 hover:bg-white/5 font-medium px-4 py-2 rounded-lg transition-colors text-sm whitespace-nowrap"
              >
                Projects
              </button>
              <button
                onClick={() => setEditing("new")}
                className="bg-electric-blue/20 hover:bg-electric-blue/30 text-electric-blue border border-electric-blue/50 font-medium px-4 py-2 rounded-lg transition-colors text-sm whitespace-nowrap"
              >
                + Add Server
              </button>
            </>
          )}
        </div>
      </div>

      {actionError && (
        <div className="mb-6">
          <FormError message={actionError} />
        </div>
      )}

      {showProjects && (
        <ProjectsPanel
          projects={projects}
          servers={servers}
          onSaved={saveProject}
          onRemoved={projectRemoved}
          onClose={() => setShowProjects(false)}
        />
      )}

      {editing && (
        <ServerForm
          key={editing === "new" ? "new" : editing.id}
          server={editing === "new" ? undefined : editing}
          projects={projects}
          onProjectCreated={saveProject}
          onCancel={() => setEditing(null)}
          onSaved={(server) => {
            upsert(server);
            setEditing(null);
          }}
        />
      )}

      {limitsFor && (
        <AlertLimitsForm key={limitsFor.id} server={limitsFor} onClose={() => setLimitsFor(null)} />
      )}

      {newKey && <AgentKeyPanel agentKey={newKey} onClose={() => setNewKey(null)} />}

      {notice ? (
        <div className="glass-card py-10 px-4 text-center text-slate-500">{notice}</div>
      ) : (
        <>
          {/* Cards where the table would need sideways scrolling. */}
          <ul className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredServers.map((server) => {
              const latest = server.metrics?.[0];
              return (
                <li key={server.id} className="glass-card min-w-0 p-4 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-200 break-words">{server.name}</p>
                      <p className="text-sm text-slate-400 font-mono break-all">{server.hostName}</p>
                      <ProjectTag name={projectName(server)} />
                    </div>
                    <StatusBadge status={server.status} />
                  </div>
                  <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
                    <AgentState server={server} />
                    {latest && (
                      <dl className="flex gap-5 text-sm">
                        <div>
                          <dt className="text-xs text-slate-500">CPU</dt>
                          <dd className="text-slate-300">{latest.cpuUsage.toFixed(1)}%</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">Memory</dt>
                          <dd className="text-slate-300">{latest.memoryUsage.toFixed(1)}%</dd>
                        </div>
                      </dl>
                    )}
                  </div>
                  {canEdit && (
                    <div className="flex flex-wrap gap-2 border-t border-white/5 pt-4">{actions(server)}</div>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="hidden xl:block glass-card overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/5 bg-white/[0.02]">
                  <th className="py-4 px-3 font-semibold text-slate-300 text-sm">Server Name</th>
                  <th className="py-4 px-3 font-semibold text-slate-300 text-sm">Host</th>
                  <th className="py-4 px-3 font-semibold text-slate-300 text-sm">Status</th>
                  <th className="py-4 px-3 font-semibold text-slate-300 text-sm">Agent</th>
                  <th className="py-4 px-3 font-semibold text-slate-300 text-sm">CPU</th>
                  <th className="py-4 px-3 font-semibold text-slate-300 text-sm">Memory</th>
                  {canEdit && <th className="py-4 px-3"><span className="sr-only">Actions</span></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredServers.map((server) => {
                  const latest = server.metrics?.[0];
                  return (
                    <tr key={server.id} className="hover:bg-white/[0.02] transition-colors group">
                      <td className="py-4 px-3 max-w-64">
                        <p className="font-medium text-slate-200 break-words group-hover:text-electric-blue transition-colors">
                          {server.name}
                        </p>
                        <ProjectTag name={projectName(server)} />
                      </td>
                      <td className="py-4 px-3 max-w-64 text-slate-400 font-mono text-sm break-words">
                        {server.hostName}
                      </td>
                      <td className="py-4 px-3">
                        <StatusBadge status={server.status} />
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
                          <div className="flex min-w-64 flex-wrap justify-end gap-2 whitespace-nowrap">
                            {actions(server)}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

function StatusBadge({ status }: { status: ServerStatus }) {
  const { badge, dot, label } = SERVER_STATUS[status];
  return (
    <span className={`inline-flex shrink-0 px-2.5 py-1 rounded-full text-xs font-medium border items-center gap-1.5 ${badge}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}

function ProjectTag({ name }: { name?: string }) {
  if (!name) return null;
  return <p className="mt-1 text-xs text-slate-500 break-words">📁 {name}</p>;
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
