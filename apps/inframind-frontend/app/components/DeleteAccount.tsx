"use client";

import { useState } from "react";
import { errorMessage } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Field, FormError } from "./AuthForm";

/** Lets someone delete their own account, after typing their password. */
export function DeleteAccount() {
  const { user, deleteAccount } = useAuth();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!window.confirm(`Delete the account ${user?.email} for good?`)) return;
    setError(null);
    setBusy(true);
    try {
      await deleteAccount(password); // ends in a full page load
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <h2 className="text-lg font-semibold text-white">Delete your account</h2>
      <p className="text-sm text-slate-400 mt-1 mb-4">
        Permanently deletes your account. An organisation where you&apos;re the only member is deleted
        too, with all its servers, metrics, alerts, projects and webhooks. This can&apos;t be undone.
      </p>
      <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
        <div className="flex-1">
          <Field
            label="Your password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <button
          type="submit"
          disabled={busy || !password}
          className="border border-red-500/30 text-red-400 hover:bg-red-500/10 px-5 py-2.5 text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
        >
          {busy ? "Deleting…" : "Delete my account"}
        </button>
      </div>
      <div className="mt-3">
        <FormError message={error} />
      </div>
    </form>
  );
}
