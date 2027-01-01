"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../lib/auth";
import { useSocketStatus } from "../lib/socket";
import OrganizationSwitcher from "./OrganizationSwitcher";
import { initials, ROLE_LABEL } from "../lib/status";

const LIVE_STATUS = {
  live: { label: "Live", dot: "bg-emerald-500", ping: true, text: "text-emerald-500" },
  connecting: { label: "Connecting…", dot: "bg-amber-500", ping: true, text: "text-amber-400" },
  offline: { label: "Live updates offline", dot: "bg-slate-500", ping: false, text: "text-slate-400" },
};

export default function TopBar({ onOpenNav }: { onOpenNav: () => void }) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const status = LIVE_STATUS[useSocketStatus()];
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menuOpen]);

  const signOut = async () => {
    await logout();
    router.replace("/login");
  };

  return (
    <header className="h-16 bg-navy-900/50 backdrop-blur-md border-b border-white/5 flex items-center justify-between px-4 sm:px-8 sticky top-0 z-10">
      <div className="flex items-center min-w-0">
        <button
          onClick={onOpenNav}
          aria-label="Open menu"
          className="lg:hidden -ml-1 p-3 text-xl leading-none text-slate-300 hover:text-white"
        >
          ☰
        </button>
        <OrganizationSwitcher />
      </div>
      <div className="flex items-center gap-2 sm:gap-6 shrink-0">
        <div className="flex items-center gap-2" title="Real-time connection to the backend">
          <span className="relative flex h-2.5 w-2.5">
            {status.ping && (
              <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${status.dot} opacity-75`} />
            )}
            <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${status.dot}`} />
          </span>
          <span className={`text-sm font-medium sr-only sm:not-sr-only ${status.text}`}>{status.label}</span>
        </div>

        {user && (
          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setMenuOpen((open) => !open)}
              className="flex items-center gap-3 rounded-lg px-2 py-1 hover:bg-white/5 transition-colors"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
            >
              <div className="text-right hidden sm:block">
                <p className="text-sm font-medium text-slate-200 leading-tight">{user.name ?? user.email}</p>
                <p className="text-xs text-slate-400">{user.role && ROLE_LABEL[user.role]}</p>
              </div>
              <div className="h-8 w-8 rounded-full bg-gradient-to-tr from-electric-blue to-electric-cyan p-[2px]">
                <div className="h-full w-full rounded-full bg-navy-800 flex items-center justify-center border border-navy-900">
                  <span className="text-xs font-bold text-white">{initials(user)}</span>
                </div>
              </div>
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-56 rounded-xl border border-white/10 bg-navy-800 shadow-xl p-2"
              >
                <div className="px-3 py-2 border-b border-white/5 mb-1">
                  <p className="text-sm text-slate-200 truncate">{user.email}</p>
                  <p className="text-xs text-slate-400">
                    {user.role && ROLE_LABEL[user.role]}
                    {user.organization && ` · ${user.organization.name}`}
                  </p>
                </div>
                <button
                  role="menuitem"
                  onClick={signOut}
                  className="w-full text-left px-3 py-2 rounded-lg text-sm text-slate-300 hover:bg-white/5 hover:text-white transition-colors"
                >
                  Sign out
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
