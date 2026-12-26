"use client";

import { useState } from "react";
import DashboardLayout from "../../components/DashboardLayout";
import { FormError } from "../../components/AuthForm";
import { DeleteAccount } from "../../components/DeleteAccount";
import { WebhookSettings } from "../../components/WebhookSettings";
import { api, errorMessage } from "../../lib/api";
import { useAuth } from "../../lib/auth";

export default function SettingsPage() {
  const { can } = useAuth();
  // Everyone can change their own password. The organisation and its webhooks
  // are ADMIN only; webhook URLs are often secrets, so the API limits them too.
  return (
    <DashboardLayout>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white mb-2">Settings</h1>
        <p className="text-slate-400">
          Your account{can("ADMIN") && ", this organisation and where its alerts go"}.
        </p>
      </div>
      <PasswordSettings />
      {can("ADMIN") && (
        <>
          <OrganizationSettings />
          <WebhookSettings />
        </>
      )}
      <LeaveOrDelete />
      <section className="glass-card p-4 sm:p-6 mt-8">
        <DeleteAccount />
      </section>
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
    <section className="glass-card p-4 sm:p-6 mb-8">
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
    <section className="glass-card p-4 sm:p-6 mb-8">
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
    <section className="glass-card p-4 sm:p-6 mt-8 space-y-6">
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
