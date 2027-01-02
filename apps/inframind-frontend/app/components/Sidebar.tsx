"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "../lib/auth";
import { BACKEND_PUBLIC_URL } from "../lib/socket";
import type { Role } from "../lib/api";

interface NavItem {
  name: string;
  href: string;
  icon: string;
  minRole?: Role;
  external?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { name: "Dashboard", href: "/", icon: "📊" },
  { name: "Servers", href: "/servers", icon: "🖥️" },
  { name: "Metrics", href: "/metrics", icon: "📈" },
  { name: "Alerts", href: "/alerts", icon: "⚠️" },
  { name: "Users", href: "/users", icon: "👥", minRole: "ADMIN" },
  { name: "Settings", href: "/settings", icon: "⚙️" },
  {
    name: "API Docs",
    href: `${BACKEND_PUBLIC_URL}/api-docs`,
    icon: "📖",
    external: true,
  },
];

export default function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pathname = usePathname();
  const { can } = useAuth();

  return (
    <>
    {open && (
      <button
        aria-label="Close menu"
        onClick={onClose}
        className="enter-fade lg:hidden fixed inset-0 z-20 bg-black/60"
      />
    )}
    <div
      className={`w-64 h-dvh bg-navy-900 border-r border-white/5 flex flex-col fixed left-0 top-0 z-30 transition-[transform,visibility] duration-300 ease-out lg:visible lg:translate-x-0 ${
        open ? "visible translate-x-0" : "invisible -translate-x-full"
      }`}
    >
      <div className="h-16 flex items-center px-6 border-b border-white/5">
        <span className="text-xl font-bold text-gradient tracking-wide">Inframind</span>
      </div>

      <nav aria-label="Main" className="flex-1 overflow-y-auto px-4 py-6 space-y-2">
        {NAV_ITEMS.filter((item) => !item.minRole || can(item.minRole)).map((item) => {
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.name}
              href={item.href}
              onClick={onClose}
              aria-current={isActive ? "page" : undefined}
              target={item.external ? "_blank" : undefined}
              rel={item.external ? "noreferrer" : undefined}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-200 ${
                isActive
                  ? "bg-electric-blue/10 text-electric-blue shadow-[0_0_15px_rgba(59,130,246,0.15)]"
                  : "text-slate-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <span className="text-lg">{item.icon}</span>
              <span className="font-medium">{item.name}</span>
            </Link>
          );
        })}
      </nav>
    </div>
    </>
  );
}
