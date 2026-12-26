"use client";

import { useEffect, useRef, useState } from "react";
import { api, errorMessage, type Project, type Server } from "../lib/api";
import { Field, FormActions, FormError, SelectField } from "./AuthForm";

const NEW_PROJECT = "new";

/** Adds a server, or changes the name, host and project of `server`. */
export function ServerForm({
  server,
  projects,
  onProjectCreated,
  onSaved,
  onCancel,
}: {
  server?: Server;
  projects: Project[];
  onProjectCreated: (project: Project) => void;
  onSaved: (server: Server) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(server?.name ?? "");
  const [hostName, setHostName] = useState(server?.hostName ?? "");
  const [projectId, setProjectId] = useState(server?.projectId ?? "");
  const [projectName, setProjectName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  // It opens above the servers, which may be scrolled down.
  useEffect(() => {
    // In braces: newer browsers return a promise, which React would take for a cleanup.
    form.current?.scrollIntoView({ block: "nearest" });
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      let chosen = projectId;
      if (chosen === NEW_PROJECT) {
        const project = await api.createProject(projectName);
        onProjectCreated(project);
        // If saving the server fails, a second try uses this project.
        chosen = project.id;
        setProjectId(chosen);
      }
      const body = { name, hostName, projectId: chosen || null };
      onSaved(
        server
          ? await api.updateServer(server.id, body)
          : await api.createServer({ ...body, status: "ONLINE" }),
      );
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <form
      ref={form}
      onSubmit={submit}
      aria-label={server ? `Edit ${server.name}` : "New server"}
      className="glass-card scroll-mt-20 mb-6 p-5 space-y-4"
    >
      <h3 className="font-medium text-slate-200 break-words">{server ? `Edit ${server.name}` : "New server"}</h3>
      <FormError message={error} />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Field
          label="Name"
          required
          maxLength={100}
          placeholder="web-prod-01"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Field
          label="Host"
          required
          maxLength={255}
          autoCapitalize="none"
          placeholder="10.0.1.10 or web-01.example.com"
          value={hostName}
          onChange={(e) => setHostName(e.target.value)}
        />
        <SelectField label="Project" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          <option value="">No project</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
          <option value={NEW_PROJECT}>+ New project…</option>
        </SelectField>
        {projectId === NEW_PROJECT && (
          <Field
            label="New project's name"
            required
            autoFocus
            maxLength={100}
            placeholder="e.g. Online shop"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
          />
        )}
      </div>
      <FormActions busy={busy} submit={server ? "Save changes" : "Add server"} onCancel={onCancel} />
    </form>
  );
}
