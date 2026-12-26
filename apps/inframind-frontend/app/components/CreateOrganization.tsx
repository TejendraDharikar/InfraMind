"use client";

import { useState } from "react";
import { errorMessage } from "../lib/api";
import { useAuth } from "../lib/auth";
import { AuthCard, Field, FormError, SubmitButton } from "./AuthForm";
import { DeleteAccount } from "./DeleteAccount";

/**
 * Shown to a signed-in user who belongs to no organisation, for example after
 * being removed from their only one. They can start their own, or wait for an
 * admin to add them to an existing one.
 */
export default function CreateOrganization() {
  const { user, createOrganization, logout } = useAuth();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await createOrganization(name.trim());
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const signOut = async () => {
    await logout();
    window.location.assign("/login");
  };

  return (
    <AuthCard
      title="Create an organisation"
      subtitle={`${user?.email ?? "Your account"} isn't a member of any organisation yet. Start your own, or ask an admin to add you to theirs.`}
      footer={
        <button onClick={signOut} className="text-electric-blue hover:underline">
          Sign out
        </button>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <FormError message={error} />
        <Field
          label="Organisation name"
          required
          maxLength={100}
          placeholder="e.g. Acme Infrastructure"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <SubmitButton busy={busy}>{busy ? "Creating…" : "Create organisation"}</SubmitButton>
      </form>
      <details className="mt-6 text-sm">
        <summary className="cursor-pointer text-slate-400">Don&apos;t need your account any more?</summary>
        <div className="mt-4">
          <DeleteAccount />
        </div>
      </details>
    </AuthCard>
  );
}
