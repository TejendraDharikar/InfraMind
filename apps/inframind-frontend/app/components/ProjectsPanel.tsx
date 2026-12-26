"use client";

import { useState } from "react";
import { api, errorMessage, type Project, type Server } from "../lib/api";
import { useAuth } from "../lib/auth";
import { FormError, RowButton } from "./AuthForm";

const inputClass =
  "min-w-0 flex-1 bg-navy-800 border border-white/10 rounded-lg px-3 py-2 text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-electric-blue/50";

/** Lists the organisation's projects, and creates, renames and deletes them. */
export function ProjectsPanel({
  projects,
  servers,
  onSaved,
  onRemoved,
  onClose,
}: {
  projects: Project[];
  servers: Server[];
  onSaved: (project: Project) => void;
  onRemoved: (id: string) => void;
  onClose: () => void;
}) {
  const { user, can } = useAuth();
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const create = (event: React.FormEvent) => {
    event.preventDefault();
    run(async () => {
      onSaved(await api.createProject(newName));
      setNewName("");
    });
  };

  const rename = (event: React.FormEvent) => {
    event.preventDefault();
    if (!renaming) return;
    run(async () => {
      onSaved(await api.renameProject(renaming.id, renaming.name));
      setRenaming(null);
    });
  };

  const remove = (project: Project) => {
    if (!window.confirm(`Delete the project ${project.name}? Its servers stay, without a project.`)) return;
    run(async () => {
      await api.deleteProject(project.id);
      onRemoved(project.id);
    });
  };

  return (
    <section aria-label="Projects" className="glass-card mb-6 p-5 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-medium text-slate-200">Projects</h3>
          <p className="text-xs text-slate-400 mt-1">
            Group servers that belong together, such as one customer&apos;s or one app&apos;s. Choose a
            server&apos;s project with Edit.
          </p>
        </div>
        <button onClick={onClose} className="text-slate-400 hover:text-white text-sm font-medium">
          Close
        </button>
      </div>
      <FormError message={error} />

      {projects.length > 0 && (
        <ul className="divide-y divide-white/5">
          {projects.map((project) => {
            const count = servers.filter((server) => server.projectId === project.id).length;
            const canManage = project.ownerId === user?.id || can("ADMIN");
            return (
              <li key={project.id} className="py-3">
                {renaming?.id === project.id ? (
                  <form onSubmit={rename} className="flex flex-wrap gap-2">
                    <input
                      aria-label={`New name for ${project.name}`}
                      required
                      autoFocus
                      maxLength={100}
                      value={renaming.name}
                      onChange={(e) => setRenaming({ id: project.id, name: e.target.value })}
                      className={inputClass}
                    />
                    <RowButton type="submit" disabled={busy}>
                      Save
                    </RowButton>
                    <RowButton onClick={() => setRenaming(null)}>Cancel</RowButton>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="min-w-0 text-sm text-slate-200 break-words">
                      {project.name}{" "}
                      <span className="text-slate-500">
                        · {count} {count === 1 ? "server" : "servers"}
                      </span>
                    </p>
                    {canManage && (
                      <div className="flex gap-2">
                        <RowButton
                          disabled={busy}
                          aria-label={`Rename ${project.name}`}
                          onClick={() => setRenaming({ id: project.id, name: project.name })}
                        >
                          Rename
                        </RowButton>
                        <RowButton
                          disabled={busy}
                          danger
                          aria-label={`Delete ${project.name}`}
                          onClick={() => remove(project)}
                        >
                          Delete
                        </RowButton>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <form onSubmit={create} className="flex gap-2">
        <input
          aria-label="New project's name"
          required
          maxLength={100}
          placeholder="New project's name"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          className={inputClass}
        />
        <RowButton type="submit" disabled={busy}>
          Create
        </RowButton>
      </form>
    </section>
  );
}
