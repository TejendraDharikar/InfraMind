"use client";

import { useState, useEffect } from "react";
import DashboardLayout from "../components/DashboardLayout";
import { FormError } from "../components/AuthForm";
import { api, errorMessage, type Webhook } from "../lib/api";
import { useAuth } from "../lib/auth";

export default function SettingsPage() {
  const { can } = useAuth();
  // Everyone can change their own password. The organisation and its webhooks
  // are ADMIN only; webhook URLs are often secrets, so the API limits them too.
  return (
    <DashboardLayout>
      <PasswordSettings />
      {can("ADMIN") && (
        <>
          <OrganizationSettings />
          <WebhookSettings />
        </>
      )}
      <LeaveOrDelete />
    </DashboardLayout>
  );
}

const inputClass =
  "w-full bg-navy-800 border border-white/10 rounded-lg px-3 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-electric-blue/50";

/** Changes the signed-in user's own password. */
function PasswordSettings() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSaved(false);
    if (next !== confirm) {
      setError("The new passwords don't match");
      return;
    }
    setBusy(true);
    try {
      await api.changePassword(current, next);
      setCurrent("");
      setNext("");
      setConfirm("");
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const field = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    autoComplete: string,
  ) => (
    <label className="block flex-1">
      <span className="block text-xs font-medium text-slate-300 mb-1.5">{label}</span>
      <input
        type="password"
        required
        minLength={autoComplete === "new-password" ? 8 : undefined}
        maxLength={128}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={inputClass}
      />
    </label>
  );

  return (
    <section className="glass-card p-6 mb-8">
      <h2 className="text-lg font-semibold text-white">Password</h2>
      <p className="text-sm text-slate-400 mt-1 mb-4">
        If an admin set up your account, change the starting password they gave you. At least 8
        characters. Changing it signs you out on every other device.
      </p>
      <form onSubmit={save} className="flex flex-col lg:flex-row gap-3 lg:items-end">
        {field("Current password", current, setCurrent, "current-password")}
        {field("New password", next, setNext, "new-password")}
        {field("Confirm new password", confirm, setConfirm, "new-password")}
        <button
          type="submit"
          disabled={busy}
          className="bg-electric-blue hover:bg-blue-500 text-white px-5 py-2.5 text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
        >
          {busy ? "Saving…" : "Change password"}
        </button>
      </form>
      <div className="mt-3">
        <FormError message={error} />
        {saved && (
          <p className="text-sm text-emerald-400">
            Password changed. You&apos;ve been signed out everywhere else.
          </p>
        )}
      </div>
    </section>
  );
}

/** Renames the current organisation (ADMIN and above). */
function OrganizationSettings() {
  const { user, refresh } = useAuth();
  const [name, setName] = useState(user?.organization?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSaved(false);
    setBusy(true);
    try {
      await api.renameOrganization(name.trim());
      await refresh(); // the switcher shows the new name
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="glass-card p-6 mb-8">
      <h2 className="text-lg font-semibold text-white">Organisation</h2>
      <p className="text-sm text-slate-400 mt-1 mb-4">
        Everything on this dashboard belongs to this organisation.
      </p>
      <form onSubmit={save} className="flex flex-col sm:flex-row gap-3 sm:items-end">
        <label className="block flex-1">
          <span className="block text-xs font-medium text-slate-300 mb-1.5">Name</span>
          <input
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
          />
        </label>
        <button
          type="submit"
          disabled={busy || name.trim() === user?.organization?.name}
          className="bg-electric-blue hover:bg-blue-500 text-white px-5 py-2.5 text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
        >
          {busy ? "Saving…" : "Rename"}
        </button>
      </form>
      <div className="mt-3">
        <FormError message={error} />
        {saved && <p className="text-sm text-emerald-400">Saved.</p>}
      </div>
    </section>
  );
}

/** Leaving the current organisation (anyone) and deleting it (SUPER_ADMIN). */
function LeaveOrDelete() {
  const { user, can, leaveOrganization, deleteOrganization } = useAuth();
  const name = user?.organization?.name ?? "";
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Both end in a full page load, so `busy` only resets on failure.
  const run = async (action: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const leave = () => {
    if (window.confirm(`Leave ${name}? You'll need an admin to add you back.`)) {
      run(leaveOrganization);
    }
  };

  const dangerButton =
    "border border-red-500/30 text-red-400 hover:bg-red-500/10 px-5 py-2.5 text-sm font-medium rounded-lg transition-colors disabled:opacity-50";

  return (
    <section className="glass-card p-6 mt-8 space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-white">Leave organisation</h2>
        <p className="text-sm text-slate-400 mt-1 mb-4">
          You lose access to {name}. Your account and other organisations stay.
        </p>
        <button onClick={leave} disabled={busy} className={dangerButton}>
          Leave {name}
        </button>
      </div>
      {can("SUPER_ADMIN") && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(() => deleteOrganization(typed));
          }}
        >
          <h2 className="text-lg font-semibold text-white">Delete organisation</h2>
          <p className="text-sm text-slate-400 mt-1 mb-4">
            Permanently deletes {name} for every member, with all its servers, metrics, alerts,
            projects and webhooks. This can&apos;t be undone.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
            <label className="block flex-1">
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Type {name} to confirm
              </span>
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
                className={inputClass}
              />
            </label>
            <button type="submit" disabled={busy || typed.trim() !== name} className={dangerButton}>
              Delete organisation
            </button>
          </div>
        </form>
      )}
      <FormError message={error} />
    </section>
  );
}

/** Where to find a webhook URL in Slack and Discord. */
function WebhookHelp() {
  const guides = [
    {
      name: "Slack",
      steps: [
        "Go to api.slack.com/apps, create an app “From scratch” and pick your workspace.",
        "Open Incoming Webhooks and turn it on.",
        "Choose Add New Webhook, pick a channel, then copy the URL (hooks.slack.com/…).",
      ],
    },
    {
      name: "Discord",
      steps: [
        "Open the channel’s settings (the gear), then Integrations → Webhooks.",
        "Choose New Webhook and name it.",
        "Choose Copy Webhook URL (discord.com/api/webhooks/…).",
      ],
    },
  ];
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-slate-400">
      {guides.map((guide) => (
        <details key={guide.name} className="rounded-lg border border-white/10 p-3">
          <summary className="cursor-pointer text-slate-300">
            How to get a {guide.name} URL
          </summary>
          <ol className="list-decimal ml-5 mt-2 space-y-1">
            {guide.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </details>
      ))}
    </div>
  );
}

function WebhookSettings() {
  const [webhooks, setWebhooks] = useState<Webhook[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAdding, setIsAdding] = useState(false);
  
  // Form State
  const [newName, setNewName] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [newEvents, setNewEvents] = useState("critical_alert");
  const [isSubmitting, setIsSubmitting] = useState(false);
  // The result of the last "Send test", shown on that webhook's row.
  const [test, setTest] = useState<{ id: string; ok?: boolean; message: string } | null>(null);

  const fetchWebhooks = async () => {
    try {
      setIsLoading(true);
      setWebhooks(await api.getWebhooks());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchWebhooks();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName || !newUrl || !newEvents) return;
    
    try {
      setIsSubmitting(true);
      setError(null);
      const created = await api.createWebhook({ name: newName, url: newUrl, events: newEvents, isActive: true });
      setWebhooks((prev) => [created, ...prev]);
      setIsAdding(false);
      setNewName("");
      setNewUrl("");
      setNewEvents("critical_alert");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteWebhook(id);
      setWebhooks((prev) => prev.filter((w) => w.id !== id));
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const handleTest = async (id: string) => {
    setTest({ id, message: "Sending…" });
    try {
      await api.testWebhook(id);
      setTest({ id, ok: true, message: "Delivered. Check the channel for the test message." });
    } catch (err) {
      setTest({ id, ok: false, message: `Not delivered: ${errorMessage(err)}` });
    }
  };

  const handleToggle = async (id: string) => {
    try {
      const updated = await api.toggleWebhook(id);
      setWebhooks((prev) => prev.map((w) => (w.id === id ? updated : w)));
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white mb-2">Settings & Integrations</h1>
        <p className="text-slate-400">Manage external integrations and webhook destinations.</p>
      </div>

      <div className="glass-card p-6 md:p-8">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl font-semibold text-slate-100 flex items-center gap-2">
            <span className="text-electric-blue">🔗</span> Webhooks
          </h2>
          {!isAdding && (
            <button 
              onClick={() => setIsAdding(true)}
              className="bg-electric-blue/20 hover:bg-electric-blue/30 text-electric-blue border border-electric-blue/50 font-medium px-4 py-2 rounded-lg transition-colors flex items-center gap-2 text-sm"
            >
              + Add Webhook
            </button>
          )}
        </div>

        <div className="mb-6">
          <FormError message={error} />
        </div>

        {isAdding && (
          <form onSubmit={handleAdd} className="mb-8 p-5 bg-navy-900/50 rounded-xl border border-white/5 space-y-4">
            <h3 className="font-medium text-slate-200 mb-2">Configure New Webhook</h3>
            <WebhookHelp />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Name / Identifier</label>
                <input 
                  type="text" 
                  required
                  placeholder="e.g. Slack Critical Alerts"
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  className="w-full bg-navy-800 border border-white/10 rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-electric-blue"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Destination URL</label>
                <input 
                  type="url" 
                  required
                  placeholder="https://hooks.slack.com/services/..."
                  value={newUrl}
                  onChange={e => setNewUrl(e.target.value)}
                  className="w-full bg-navy-800 border border-white/10 rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-electric-blue"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs text-slate-400 mb-1">Subscribed Events</label>
                <select 
                  value={newEvents}
                  onChange={e => setNewEvents(e.target.value)}
                  className="w-full bg-navy-800 border border-white/10 rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-electric-blue"
                >
                  <option value="critical_alert">Critical Alerts Only</option>
                  <option value="all">All Anomalies & Alerts</option>
                </select>
              </div>
            </div>
            <div className="flex gap-3 justify-end pt-2">
              <button 
                type="button" 
                onClick={() => setIsAdding(false)}
                className="text-slate-400 hover:text-white px-4 py-2 text-sm font-medium transition-colors"
              >
                Cancel
              </button>
              <button 
                type="submit" 
                disabled={isSubmitting}
                className="bg-electric-blue hover:bg-blue-500 text-white px-5 py-2 text-sm font-medium rounded-lg transition-colors disabled:opacity-50 shadow-[0_0_15px_rgba(59,130,246,0.3)]"
              >
                {isSubmitting ? "Saving..." : "Save Webhook"}
              </button>
            </div>
          </form>
        )}

        <div className="space-y-4">
          {isLoading ? (
            <div className="text-center py-8 text-slate-500">Loading webhooks...</div>
          ) : webhooks.length === 0 ? (
            <div className="text-center py-8 text-slate-500 border border-dashed border-white/10 rounded-xl bg-white/[0.01]">
              <p>No webhooks configured yet.</p>
              <p className="text-sm mt-1">Add a webhook to forward AI alerts to Slack, Discord, or custom endpoints.</p>
            </div>
          ) : (
            webhooks.map(webhook => (
              <div key={webhook.id} className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-xl border border-white/5 bg-white/[0.02] hover:bg-white/[0.04] transition-colors">
                <div>
                  <div className="flex items-center gap-3 mb-1">
                    <span className={`w-2 h-2 rounded-full ${webhook.isActive ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]' : 'bg-slate-500'}`}></span>
                    <h4 className="font-semibold text-slate-200">{webhook.name}</h4>
                    <span className="text-xs font-mono bg-black/30 text-electric-cyan px-2 py-0.5 rounded">
                      {webhook.events}
                    </span>
                  </div>
                  <p className="text-sm text-slate-400 font-mono truncate max-w-[300px] md:max-w-md ml-5">
                    {webhook.url}
                  </p>
                  {test?.id === webhook.id && (
                    <p
                      role="status"
                      className={`text-sm mt-1 ml-5 ${test.ok === undefined ? "text-slate-400" : test.ok ? "text-emerald-400" : "text-red-400"}`}
                    >
                      {test.message}
                    </p>
                  )}
                </div>
                
                <div className="flex items-center gap-3 ml-5 md:ml-0">
                  <button
                    onClick={() => handleTest(webhook.id)}
                    disabled={test?.id === webhook.id && test.ok === undefined}
                    className="text-sm font-medium px-3 py-1.5 rounded-lg border border-electric-blue/30 text-electric-blue hover:bg-electric-blue/10 transition-colors disabled:opacity-50"
                  >
                    Send test
                  </button>
                  <button 
                    onClick={() => handleToggle(webhook.id)}
                    className={`text-sm font-medium px-3 py-1.5 rounded-lg border transition-colors ${webhook.isActive ? 'border-amber-500/30 text-amber-400 hover:bg-amber-500/10' : 'border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10'}`}
                  >
                    {webhook.isActive ? 'Disable' : 'Enable'}
                  </button>
                  <button 
                    onClick={() => handleDelete(webhook.id)}
                    className="text-sm font-medium px-3 py-1.5 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/10 transition-colors"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}
