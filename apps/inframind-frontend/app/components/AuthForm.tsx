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
    <div className="min-h-screen bg-navy-900 flex items-center justify-center p-6">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <Link href="/" prefetch={false} className="text-3xl font-bold text-gradient tracking-wide">
            Inframind
          </Link>
          <p className="text-slate-400 mt-2">AI-assisted infrastructure monitoring</p>
        </div>
        <div className="glass-card p-8">
          <h1 className="text-xl font-semibold text-white">{title}</h1>
          <p className="text-sm text-slate-400 mt-1 mb-6">{subtitle}</p>
          {children}
        </div>
        <p className="text-center text-sm text-slate-400 mt-6">{footer}</p>
      </div>
    </div>
  );
}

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
        className="w-full bg-navy-800 border border-white/10 rounded-lg px-3 py-2.5 text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-electric-blue/50 focus:ring-1 focus:ring-electric-blue/50 transition-all"
      />
      {hint && <span className="block text-xs text-slate-500 mt-1">{hint}</span>}
    </label>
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
