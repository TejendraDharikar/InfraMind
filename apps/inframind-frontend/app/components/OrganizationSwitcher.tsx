"use client";

import { useEffect, useRef, useState } from "react";
import { errorMessage } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ROLE_LABEL } from "../lib/status";

/**
 * The current organisation, and a menu to switch to another of the user's
 * organisations or create a new one. Both reload the app into that
 * organisation.
 */
export default function OrganizationSwitcher() {
  const { user, switchOrganization, createOrganization } = useAuth();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  if (!user?.organization) return null;
  const current = user.organization;

  const run = async (action: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    try {
      await action(); // reloads the page on success
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const submitNew = (event: React.FormEvent) => {
    event.preventDefault();
    run(() => createOrganization(name.trim()));
  };

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-lg px-3 py-1.5 hover:bg-white/5 transition-colors"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Switch organisation"
      >
        <span className="h-6 w-6 rounded-md bg-electric-blue/20 text-electric-blue text-xs font-bold flex items-center justify-center">
          {current.name.charAt(0).toUpperCase()}
        </span>
        <span className="text-sm font-medium text-slate-200 max-w-[9rem] sm:max-w-[16rem] truncate">{current.name}</span>
        <span className="text-slate-500 text-xs">▾</span>
      </button>

      {open && (
        <div
          role="menu"
          className="enter-pop fixed left-4 right-4 top-16 sm:absolute sm:left-0 sm:right-auto sm:top-auto sm:mt-2 sm:w-72 rounded-xl border border-white/10 bg-navy-800 shadow-xl p-2"
        >
          <p className="px-3 pt-1 pb-2 text-xs font-medium uppercase tracking-wide text-slate-500">
            Organisations
          </p>
          {user.organizations.map((org) => {
            const isCurrent = org.id === current.id;
            return (
              <button
                key={org.id}
                role="menuitem"
                disabled={isCurrent || busy}
                onClick={() => run(() => switchOrganization(org.id))}
                className={`w-full flex items-center justify-between gap-3 text-left px-3 py-2 rounded-lg text-sm transition-colors ${
                  isCurrent ? "bg-white/5 text-white" : "text-slate-300 hover:bg-white/5 hover:text-white"
                } disabled:cursor-default`}
              >
                <span className="truncate">{org.name}</span>
                <span className="shrink-0 text-xs text-slate-500">
                  {isCurrent ? "Current" : ROLE_LABEL[org.role]}
                </span>
              </button>
            );
          })}

          <div className="border-t border-white/5 mt-1 pt-1">
            {creating ? (
              <form onSubmit={submitNew} className="p-2 space-y-2">
                <input
                  autoFocus
                  required
                  maxLength={100}
                  placeholder="Organisation name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-navy-900 border border-white/10 rounded-lg px-3 py-2 text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-electric-blue/50"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="flex-1 bg-electric-blue hover:bg-blue-500 text-white py-1.5 text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
                  >
                    {busy ? "Creating…" : "Create"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreating(false)}
                    className="px-3 text-sm text-slate-400 hover:text-white"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <button
                role="menuitem"
                onClick={() => setCreating(true)}
                className="w-full text-left px-3 py-2 rounded-lg text-sm text-electric-blue hover:bg-white/5 transition-colors"
              >
                + New organisation
              </button>
            )}
          </div>

          {error && <p role="alert" className="px-3 pb-2 text-xs text-red-400">{error}</p>}
        </div>
      )}
    </div>
  );
}
