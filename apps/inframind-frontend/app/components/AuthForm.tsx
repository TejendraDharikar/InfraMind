"use client";

import Link from "next/link";

/** Shared frame for the sign-in and sign-up screens. */
export function AuthCard({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-navy-900 bg-[radial-gradient(60rem_40rem_at_50%_0%,rgb(37_99_235/0.22),transparent)] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <Link href="/" prefetch={false} className="text-3xl font-bold text-gradient tracking-wide">
            Inframind
          </Link>
          <p className="text-slate-400 mt-2">Server monitoring and alerts for small teams</p>
        </div>
        <div className="glass-card enter-card p-5 sm:p-8">
          <h1 className="text-xl font-semibold text-white">{title}</h1>
          <p className="text-sm text-slate-400 mt-1 mb-6">{subtitle}</p>
          {children}
        </div>
        <p className="text-center text-sm text-slate-400 mt-6">{footer}</p>
      </div>
    </div>
  );
}

const controlClass =
  "w-full bg-navy-800 border border-white/10 rounded-lg px-3 py-2.5 text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-electric-blue/50 focus:ring-1 focus:ring-electric-blue/50 transition-all";

export function Field({
  label,
  hint,
  ...input
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-slate-300 mb-1.5">{label}</span>
      <input
        {...input}
        className={controlClass}
      />
      {hint && <span className="block text-xs text-slate-500 mt-1">{hint}</span>}
    </label>
  );
}

export function SelectField({
  label,
  children,
  ...select
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-slate-300 mb-1.5">{label}</span>
      <select {...select} className={controlClass}>
        {children}
      </select>
    </label>
  );
}

/** Cancel and submit, at the end of a form inside a page. */
export function FormActions({
  busy,
  submit,
  onCancel,
}: {
  busy: boolean;
  submit: string;
  onCancel: () => void;
}) {
  return (
    <div className="flex gap-3 justify-end">
      <button type="button" onClick={onCancel} className="text-slate-400 hover:text-white px-4 py-2 text-sm font-medium">
        Cancel
      </button>
      <button
        type="submit"
        disabled={busy}
        className="bg-electric-blue hover:bg-blue-500 text-white px-5 py-2 text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
      >
        {busy ? "Saving…" : submit}
      </button>
    </div>
  );
}

/** A small action on a row or card. */
export function RowButton({
  danger,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { danger?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={`text-sm font-medium px-3 py-1.5 rounded-lg border transition-colors disabled:opacity-50 ${
        danger
          ? "border-red-500/30 text-red-400 hover:bg-red-500/10"
          : "border-white/10 text-slate-300 hover:bg-white/5"
      }`}
    />
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="bg-red-500/10 border border-red-500/20 text-red-400 text-sm rounded-lg px-3 py-2"
    >
      {message}
    </div>
  );
}

export function SubmitButton({ busy, children }: { busy: boolean; children: React.ReactNode }) {
  return (
    <button
      type="submit"
      disabled={busy}
      className="w-full bg-electric-blue hover:bg-blue-500 text-white py-2.5 text-sm font-semibold rounded-lg transition-colors disabled:opacity-50 shadow-[0_0_15px_rgba(59,130,246,0.3)]"
    >
      {children}
    </button>
  );
}
