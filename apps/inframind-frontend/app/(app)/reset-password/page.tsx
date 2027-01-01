"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AuthCard, Field, FormError, SubmitButton } from "../../components/AuthForm";
import { api, errorMessage } from "../../lib/api";

/** Opened from a reset link: /reset-password#<token>. */
export default function ResetPasswordPage() {
  /** Undefined until the address has been read; empty without a token. */
  const [token, setToken] = useState<string>();
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  // The part after the # never reaches a server, so only the browser has it.
  // Opening another link in the same tab only changes that part.
  useEffect(() => {
    const read = () => {
      setToken(window.location.hash.slice(1));
      setError(null);
      setDone(false);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token) return;
    if (password !== repeated) {
      setError("The passwords don't match");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await api.resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const signIn = (
    <Link href="/login" className="text-electric-blue hover:underline">
      Go to sign in
    </Link>
  );

  if (done) {
    return (
      <AuthCard
        title="Password changed"
        subtitle="You've been signed out everywhere. Sign in with your new password."
        footer={null}
      >
        <p className="text-sm">{signIn}</p>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Choose a new password" subtitle="This link works once." footer={signIn}>
      {token === "" ? (
        <FormError message="This link is incomplete. Copy the whole link, or ask for a new one." />
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <FormError message={error} />
          <Field
            label="New password"
            type="password"
            autoComplete="new-password"
            required
            autoFocus
            minLength={8}
            maxLength={128}
            hint="At least 8 characters."
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Field
            label="Repeat the new password"
            type="password"
            autoComplete="new-password"
            required
            value={repeated}
            onChange={(e) => setRepeated(e.target.value)}
          />
          <SubmitButton busy={busy || token === undefined}>{busy ? "Saving…" : "Save password"}</SubmitButton>
        </form>
      )}
    </AuthCard>
  );
}
