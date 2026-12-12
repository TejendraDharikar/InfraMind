import type { AlertSeverity, AlertStatus, Role, ServerStatus } from "./api";

interface Tone {
  label: string;
  /** Badge background, border and text classes. */
  badge: string;
  /** The small status dot. */
  dot: string;
}

export const SERVER_STATUS: Record<ServerStatus, Tone> = {
  ONLINE: {
    label: "Online",
    badge: "bg-emerald-500/10 border-emerald-500/20 text-emerald-400",
    dot: "bg-emerald-500 animate-pulse",
  },
  DEGRADED: {
    label: "Degraded",
    badge: "bg-amber-500/10 border-amber-500/20 text-amber-400",
    dot: "bg-amber-500 animate-pulse",
  },
  OFFLINE: {
    label: "Offline",
    badge: "bg-red-500/10 border-red-500/20 text-red-400",
    dot: "bg-red-500",
  },
};

export const SEVERITY: Record<
  AlertSeverity,
  Tone & { icon: string; color: string; bg: string; border: string }
> = {
  CRITICAL: {
    label: "Critical",
    icon: "🔴",
    color: "text-red-400",
    bg: "bg-red-500/10",
    border: "border-red-500/20",
    badge: "bg-red-500/10 border-red-500/20 text-red-400",
    dot: "bg-red-500",
  },
  WARNING: {
    label: "Warning",
    icon: "⚠️",
    color: "text-amber-400",
    bg: "bg-amber-500/10",
    border: "border-amber-500/20",
    badge: "bg-amber-500/10 border-amber-500/20 text-amber-400",
    dot: "bg-amber-500",
  },
  INFO: {
    label: "Info",
    icon: "ℹ️",
    color: "text-blue-400",
    bg: "bg-blue-500/10",
    border: "border-blue-500/20",
    badge: "bg-blue-500/10 border-blue-500/20 text-blue-400",
    dot: "bg-blue-500",
  },
};

/** Compound "AI insight" alerts get their own look, whatever the severity. */
export const ANOMALY_STYLE = {
  icon: "🧠",
  color: "text-purple-400",
  bg: "bg-purple-500/10",
  border: "border-purple-500/20",
};

export const alertStyle = (alert: { type: string; severity: AlertSeverity }) =>
  alert.type === "anomaly" ? ANOMALY_STYLE : SEVERITY[alert.severity];

export const ALERT_STATUS: Record<AlertStatus, Tone> = {
  OPEN: {
    label: "Open",
    badge: "bg-red-500/10 border-red-500/20 text-red-400",
    dot: "bg-red-500",
  },
  ACKNOWLEDGED: {
    label: "Acknowledged",
    badge: "bg-amber-500/10 border-amber-500/20 text-amber-400",
    dot: "bg-amber-500",
  },
  RESOLVED: {
    label: "Resolved",
    badge: "bg-emerald-500/10 border-emerald-500/20 text-emerald-400",
    dot: "bg-emerald-500",
  },
};

export const ROLE_LABEL: Record<Role, string> = {
  SUPER_ADMIN: "Super admin",
  ADMIN: "Admin",
  MEMBER: "Member",
  VIEWER: "Viewer",
};

/** Same thresholds as the backend's anomaly detection (CRITICAL level). */
export const CRITICAL_AT = { cpu: 85, memory: 90, network: 95, disk: 92 };

export const formatTimeAgo = (iso: string) => {
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
};

export const initials = (user: { name: string | null; email: string }) =>
  (user.name ?? user.email)
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
