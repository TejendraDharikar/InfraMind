"use client";

import { useEffect, useState } from "react";
import { WEBHOOK_EVENTS, webhookEvents, type TWebhookEvent } from "@inframind/contract";
import { api, errorMessage, type Webhook } from "../lib/api";
import { Field, FormActions, FormError, RowButton } from "./AuthForm";

const EVENTS: Record<TWebhookEvent, { label: string; hint: string }> = {
  critical: { label: "Critical", hint: "Usage at or over a critical limit" },
  warning: { label: "Warnings", hint: "Usage at or over a warning limit" },
  unusual: { label: "Unusual usage", hint: "Far above what is normal for that server" },
  offline: { label: "Offline", hint: "A server's agent stopped reporting" },
  recovered: { label: "Recovered", hint: "When any of the chosen problems is over" },
};
const DEFAULT_EVENTS: TWebhookEvent[] = ["critical", "offline", "recovered"];

const eventsText = (events: string) => {
  const chosen = webhookEvents(events);
  return chosen.length === WEBHOOK_EVENTS.length
    ? "All events"
    : chosen.map((event) => EVENTS[event].label).join(", ");
};

/** Where to find a webhook URL in Slack and Discord. */
function WebhookHelp() {
  const guides = [
    {
      name: "Slack",
      steps: [
        "Go to api.slack.com/apps, create an app “From scratch” and pick your workspace.",
        "Open Incoming Webhooks and turn it on.",
        "Choose Add New Webhook, pick a channel, then copy the URL (hooks.slack.com/…).",
      ],
    },
    {
      name: "Discord",
      steps: [
        "Open the channel’s settings (the gear), then Integrations → Webhooks.",
        "Choose New Webhook and name it.",
        "Choose Copy Webhook URL (discord.com/api/webhooks/…).",
      ],
    },
  ];
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-slate-400">
      {guides.map((guide) => (
        <details key={guide.name} className="rounded-lg border border-white/10 p-3">
          <summary className="cursor-pointer text-slate-300">
            How to get a {guide.name} URL
          </summary>
          <ol className="list-decimal ml-5 mt-2 space-y-1">
            {guide.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </details>
      ))}
    </div>
  );
}

/** Adds a webhook, or changes `webhook`. */
function WebhookForm({
  webhook,
  onSaved,
  onCancel,
}: {
  webhook?: Webhook;
  onSaved: (webhook: Webhook) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(webhook?.name ?? "");
  const [url, setUrl] = useState(webhook?.url ?? "");
  const [events, setEvents] = useState(webhook ? webhookEvents(webhook.events) : DEFAULT_EVENTS);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const toggle = (event: TWebhookEvent) =>
    setEvents((prev) => (prev.includes(event) ? prev.filter((e) => e !== event) : [...prev, event]));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!events.some((event) => event !== "recovered")) {
      setError("Choose at least one kind of problem to be told about.");
      return;
    }
    setBusy(true);
    setError(null);
    const body = {
      name,
      url,
      events: events.length === WEBHOOK_EVENTS.length ? "all" : events.join(","),
    };
    try {
      onSaved(
        webhook
          ? await api.updateWebhook(webhook.id, body)
          : await api.createWebhook({ ...body, isActive: true }),
      );
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      aria-label={webhook ? `Edit ${webhook.name}` : "New webhook"}
      className="p-4 sm:p-5 bg-navy-900/50 rounded-xl border border-white/5 space-y-4"
    >
      <h3 className="font-medium text-slate-200 break-words">{webhook ? `Edit ${webhook.name}` : "New webhook"}</h3>
      <FormError message={error} />
      <WebhookHelp />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Field
          label="Name"
          required
          maxLength={100}
          placeholder="e.g. Slack #ops"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Field
          label="Destination URL"
          type="url"
          required
          placeholder="https://hooks.slack.com/services/..."
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </div>
      <fieldset>
        <legend className="text-xs font-medium text-slate-300 mb-1.5">Send a message for</legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {WEBHOOK_EVENTS.map((event) => (
            <label
              key={event}
              className="flex cursor-pointer items-start gap-3 rounded-lg border border-white/10 p-3 hover:bg-white/5"
            >
              <input
                type="checkbox"
                className="mt-1"
                checked={events.includes(event)}
                onChange={() => toggle(event)}
              />
              <span>
                <span className="block text-sm text-slate-200">{EVENTS[event].label}</span>
                <span className="block text-xs text-slate-400">{EVENTS[event].hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <FormActions busy={busy} submit={webhook ? "Save changes" : "Add webhook"} onCancel={onCancel} />
    </form>
  );
}

/** Where the organisation's alerts are sent (ADMIN and above). */
export function WebhookSettings() {
  const [webhooks, setWebhooks] = useState<Webhook[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  /** The id of the webhook being edited, or "new" while adding one. */
  const [editing, setEditing] = useState<string | null>(null);
  // The result of the last "Send test", shown on that webhook's row.
  const [test, setTest] = useState<{ id: string; ok?: boolean; message: string } | null>(null);

  useEffect(() => {
    api
      .getWebhooks()
      .then(setWebhooks)
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setIsLoading(false));
  }, []);

  const replace = (updated: Webhook) =>
    setWebhooks((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));

  const run = async (action: () => Promise<void>) => {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const remove = (webhook: Webhook) => {
    if (!window.confirm(`Delete the webhook ${webhook.name}? It gets no more messages.`)) return;
    run(async () => {
      await api.deleteWebhook(webhook.id);
      setWebhooks((prev) => prev.filter((w) => w.id !== webhook.id));
    });
  };

  const sendTest = async (id: string) => {
    setTest({ id, message: "Sending…" });
    try {
      await api.testWebhook(id);
      setTest({ id, ok: true, message: "Delivered. Check the channel for the test message." });
    } catch (err) {
      setTest({ id, ok: false, message: `Not delivered: ${errorMessage(err)}` });
    }
  };

  return (
    <section className="glass-card p-4 sm:p-6">
      <div className="flex flex-wrap justify-between items-start gap-4 mb-6">
        <div>
          <h2 className="text-lg font-semibold text-white">Webhooks</h2>
          <p className="text-sm text-slate-400 mt-1">Send alerts to Slack, Discord or your own endpoint.</p>
        </div>
        {editing !== "new" && (
          <button
            onClick={() => setEditing("new")}
            className="bg-electric-blue/20 hover:bg-electric-blue/30 text-electric-blue border border-electric-blue/50 font-medium px-4 py-2 rounded-lg transition-colors text-sm"
          >
            + Add webhook
          </button>
        )}
      </div>

      <div className="space-y-4">
        <FormError message={error} />
        {editing === "new" && (
          <WebhookForm
            onCancel={() => setEditing(null)}
            onSaved={(created) => {
              setWebhooks((prev) => [created, ...prev]);
              setEditing(null);
            }}
          />
        )}

        {isLoading ? (
          <p className="text-center py-8 text-slate-500">Loading webhooks...</p>
        ) : webhooks.length === 0 ? (
          editing !== "new" && (
            <p className="text-center py-8 px-4 text-slate-500 border border-dashed border-white/10 rounded-xl">
              No webhooks yet. Without one, alerts only show up here.
            </p>
          )
        ) : (
          webhooks.map((webhook) =>
            editing === webhook.id ? (
              <WebhookForm
                key={webhook.id}
                webhook={webhook}
                onCancel={() => setEditing(null)}
                onSaved={(updated) => {
                  replace(updated);
                  setEditing(null);
                }}
              />
            ) : (
              <div
                key={webhook.id}
                className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 rounded-xl border border-white/5 bg-white/[0.02]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-3">
                    <span
                      className={`shrink-0 w-2 h-2 rounded-full ${webhook.isActive ? "bg-emerald-500" : "bg-slate-500"}`}
                    />
                    <h3 className="min-w-0 font-semibold text-slate-200 break-words">{webhook.name}</h3>
                    {!webhook.isActive && <span className="text-xs text-slate-400">Disabled</span>}
                  </div>
                  <p className="text-sm text-slate-400 mt-1">{eventsText(webhook.events)}</p>
                  <p className="text-xs text-slate-500 font-mono truncate mt-1">{webhook.url}</p>
                  {test?.id === webhook.id && (
                    <p
                      role="status"
                      className={`text-sm mt-1 ${test.ok === undefined ? "text-slate-400" : test.ok ? "text-emerald-400" : "text-red-400"}`}
                    >
                      {test.message}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap shrink-0 gap-2">
                  <RowButton
                    onClick={() => sendTest(webhook.id)}
                    disabled={test?.id === webhook.id && test.ok === undefined}
                  >
                    Send test
                  </RowButton>
                  <RowButton onClick={() => setEditing(webhook.id)}>Edit</RowButton>
                  <RowButton onClick={() => run(async () => replace(await api.toggleWebhook(webhook.id)))}>
                    {webhook.isActive ? "Disable" : "Enable"}
                  </RowButton>
                  <RowButton danger onClick={() => remove(webhook)}>
                    Delete
                  </RowButton>
                </div>
              </div>
            ),
          )
        )}
      </div>
    </section>
  );
}
