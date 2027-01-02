"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "../lib/auth";
import { SocketProvider } from "../lib/socket";
import { ROLE_LABEL } from "../lib/status";
import type { Role } from "../lib/api";
import CreateOrganization from "./CreateOrganization";
import Sidebar from "./Sidebar";
import TopBar from "./TopBar";

interface DashboardLayoutProps {
  children: React.ReactNode;
  /** Hide the page from signed-in users below this role. */
  minRole?: Role;
}

/**
 * The signed-in app shell. Renders nothing private until the session is
 * confirmed; sends signed-out visitors to /login and back afterwards.
 */
export default function DashboardLayout({ children, minRole }: DashboardLayoutProps) {
  const { state, user, can, refresh } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  // Below the lg breakpoint the sidebar slides in over the page.
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    if (state.status === "signed-out") {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [state.status, router, pathname]);

  // Esc closes the menu, as it does elsewhere.
  useEffect(() => {
    if (!navOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setNavOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [navOpen]);

  if (state.status === "unreachable") {
    return (
      <FullScreen>
        <span className="text-4xl mb-4">🛰️</span>
        <p className="text-lg font-semibold text-slate-200">{state.message}</p>
        <p className="text-sm text-slate-400 mt-1 mb-6">
          Please try again in a minute.
        </p>
        <button
          onClick={refresh}
          className="bg-electric-blue hover:bg-blue-500 text-white px-5 py-2 text-sm font-medium rounded-lg transition-colors"
        >
          Retry
        </button>
      </FullScreen>
    );
  }

  if (state.status !== "signed-in") {
    return (
      <FullScreen>
        <div className="h-8 w-8 rounded-full border-2 border-electric-blue border-t-transparent animate-spin" />
      </FullScreen>
    );
  }

  if (!user?.organization) return <CreateOrganization />;

  return (
    // Keyed by organisation: a new organisation means a new live connection.
    <SocketProvider key={user.organization.id}>
      <div className="min-h-dvh bg-navy-900 flex">
        <Sidebar open={navOpen} onClose={() => setNavOpen(false)} />
        {/* min-w-0: wide tables scroll inside their card, not off the page. */}
        <div className="flex-1 min-w-0 lg:ml-64 flex flex-col">
          <TopBar onOpenNav={() => setNavOpen(true)} />
          <main className="flex-1 p-4 sm:p-8 overflow-y-auto">
            {minRole && !can(minRole) ? (
              <div className="glass-card p-12 text-center">
                <span className="text-5xl">🔒</span>
                <p className="text-xl font-semibold text-slate-200 mt-4">
                  {ROLE_LABEL[minRole]} access required
                </p>
                <p className="text-slate-400 mt-2">
                  Ask an administrator if you need access to this page.
                </p>
              </div>
            ) : (
              <div className="enter-page">{children}</div>
            )}
          </main>
        </div>
      </div>
    </SocketProvider>
  );
}

function FullScreen({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-navy-900 flex flex-col items-center justify-center text-center p-8">
      {children}
    </div>
  );
}
