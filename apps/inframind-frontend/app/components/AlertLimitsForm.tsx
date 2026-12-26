"use client";

import { useEffect, useRef, useState } from "react";
import { AlertLimitsSchema, DEFAULT_ALERT_LIMITS } from "@inframind/contract";
import { api, errorMessage, type AlertLimits, type Server } from "../lib/api";
import { METRICS } from "../lib/metrics";
import { FormError } from "./AuthForm";

type MetricType = keyof AlertLimits;
/** What is typed for one metric. Kept while it's switched off. */
type Row = { enabled: boolean; warning: string; critical: string };
type Rows = Record<MetricType, Row>;

const toRow = (limits: AlertLimits, type: MetricType): Row => {
  const { warning, critical } = limits[type] ?? DEFAULT_ALERT_LIMITS[type];
  return { enabled: limits[type] !== null, warning: String(warning), critical: String(critical) };
};

const toRows = (limits: AlertLimits): Rows => ({
  cpu: toRow(limits, "cpu"),
  memory: toRow(limits, "memory"),
  network: toRow(limits, "network"),
  disk: toRow(limits, "disk"),
});

const toLimit = ({ enabled, warning, critical }: Row) =>
  enabled ? { warning: Number(warning), critical: Number(critical) } : null;

/** Sets from which usage one server raises alerts. */
export function AlertLimitsForm({ server, onClose }: { server: Server; onClose: () => void }) {
  const [rows, setRows] = useState<Rows | null>(null);
  const [isDefault, setIsDefault] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const section = useRef<HTMLElement>(null);

  // It opens above the table, which may be out of view.
  useEffect(() => {
    // In braces: newer browsers return a promise, which React would take for a cleanup.
    section.current?.scrollIntoView({ block: "nearest" });
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .getAlertLimits(server.id)
      .then((loaded) => {
        if (cancelled) return;
        setRows(toRows(loaded.limits));
        setIsDefault(loaded.isDefault);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [server.id]);

  const change = (type: MetricType, part: Partial<Row>) => {
    setSaved(false);
    setRows((prev) => prev && { ...prev, [type]: { ...prev[type], ...part } });
  };

  const save = async (limits: AlertLimits | null) => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const updated = await api.updateAlertLimits(server.id, limits);
      setRows(toRows(updated.limits));
      setIsDefault(updated.isDefault);
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!rows) return;
    const parsed = AlertLimitsSchema.safeParse({
      cpu: toLimit(rows.cpu),
      memory: toLimit(rows.memory),
      network: toLimit(rows.network),
      disk: toLimit(rows.disk),
    });
    if (parsed.success) {
      save(parsed.data);
      return;
    }
    const issue = parsed.error.issues[0];
    const label = METRICS.find(({ type }) => type === issue?.path[0])?.label;
    setSaved(false);
    setError(`${label}: ${issue?.message}`);
  };

  return (
    <section ref={section} aria-label={`Alert limits for ${server.name}`} className="glass-card scroll-mt-20 mb-6 p-5">
      <form onSubmit={submit} noValidate className="space-y-4">
        <div>
          <h3 className="font-medium text-slate-200">Alert limits for {server.name}</h3>
          <p className="text-xs text-slate-400 mt-1">
            An alert is raised when usage stays at or above a limit for a minute. Untick a metric to get no
            alerts for it. {isDefault ? "This server uses the default limits." : "This server has its own limits."}
          </p>
        </div>
        <FormError message={error} />

        {rows ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
            {METRICS.map(({ type, label }) => (
              <fieldset key={type} className="flex flex-wrap items-center gap-3">
                <legend className="sr-only">{label}</legend>
                <label className="flex w-full items-center sm:w-28 gap-2 text-sm text-slate-200">
                  <input
                    type="checkbox"
                    aria-label={`Alerts for ${label}`}
                    checked={rows[type].enabled}
                    onChange={(e) => change(type, { enabled: e.target.checked })}
                  />
                  {label}
                </label>
                {(["warning", "critical"] as const).map((level) => (
                  <label key={level} className="flex items-center gap-2 text-xs text-slate-400">
                    {level === "warning" ? "Warning" : "Critical"}
                    <input
                      type="number"
                      min={1}
                      max={100}
                      aria-label={`${label} ${level} limit in percent`}
                      disabled={!rows[type].enabled}
                      value={rows[type][level]}
                      onChange={(e) => change(type, { [level]: e.target.value })}
                      className="w-16 bg-navy-800 border border-white/10 rounded-lg px-2 py-1.5 text-sm text-slate-200 focus:outline-none focus:border-electric-blue/50 disabled:opacity-40"
                    />
                    %
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
        ) : (
          !error && <p className="text-sm text-slate-500">Loading limits…</p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3">
          <p role="status" className="mr-auto text-sm text-emerald-400">
            {saved && "Saved. It applies from the next reading."}
          </p>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white px-4 py-2 text-sm font-medium">
            Close
          </button>
          {!isDefault && (
            <button
              type="button"
              disabled={busy}
              onClick={() => save(null)}
              className="rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-white/5 disabled:opacity-50"
            >
              Use defaults
            </button>
          )}
          <button
            type="submit"
            disabled={busy || !rows}
            className="bg-electric-blue hover:bg-blue-500 text-white px-5 py-2 text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
          >
            {busy ? "Saving…" : "Save limits"}
          </button>
        </div>
      </form>
    </section>
  );
}
