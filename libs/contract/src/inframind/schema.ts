import z from "zod";
import { DateTimeSchema, envelope, listEnvelope } from "../common";
import {
  AlertSeveritySchema,
  AlertStatusSchema,
  ServerStatusSchema,
} from "../enums";

const limitOffset = {
  limit: z.coerce.number().int().min(1).max(1000).default(100),
  offset: z.coerce.number().int().min(0).default(0),
};

// ==========================================
// 1. Server Schemas
// ==========================================
export const ServerSchema = z.object({
  id: z.string(),
  name: z.string(),
  hostName: z.string(),
  status: ServerStatusSchema,
  createdAt: DateTimeSchema,
  updatedAt: DateTimeSchema,
  userId: z.string().nullable(),
  projectId: z.string().nullable(),
  /** First characters of the server's agent key, or null if it has none. */
  agentKeyPrefix: z.string().nullable(),
  /** When the server's agent last reported. */
  lastSeenAt: DateTimeSchema.nullable(),
});

export type TServerSchema = z.infer<typeof ServerSchema>;

export const CreateServerBodySchema = z.object({
  name: z.string().trim().min(1).max(100),
  hostName: z.string().trim().min(1).max(255),
  status: ServerStatusSchema.default("ONLINE"),
  projectId: z.string().nullable().optional(),
});

export type TCreateServerBodySchema = z.infer<typeof CreateServerBodySchema>;

export const UpdateServerBodySchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  hostName: z.string().trim().min(1).max(255).optional(),
  status: ServerStatusSchema.optional(),
  projectId: z.string().nullable().optional(),
});

export type TUpdateServerBodySchema = z.infer<typeof UpdateServerBodySchema>;

export const GetServersQuerySchema = z.object({
  status: ServerStatusSchema.optional(),
  ...limitOffset,
});

export type TGetServersQuerySchema = z.infer<typeof GetServersQuerySchema>;

const percentLimit = z
  .number()
  .int("Use whole percentages")
  .min(1, "Limits go from 1 to 100%")
  .max(100, "Limits go from 1 to 100%");

/** From which usage one metric raises alerts, in percent. */
export const MetricLimitSchema = z
  .object({ warning: percentLimit, critical: percentLimit })
  .refine((limit) => limit.warning < limit.critical, {
    message: "The warning limit must be below the critical one",
    path: ["warning"],
  });
export type TMetricLimit = z.infer<typeof MetricLimitSchema>;

/** A server's limits. Null for a metric means it never raises an alert. */
export const AlertLimitsSchema = z.object({
  cpu: MetricLimitSchema.nullable(),
  memory: MetricLimitSchema.nullable(),
  network: MetricLimitSchema.nullable(),
  disk: MetricLimitSchema.nullable(),
});
export type TAlertLimits = z.infer<typeof AlertLimitsSchema>;

/** Used by every server without limits of its own. */
export const DEFAULT_ALERT_LIMITS = {
  cpu: { warning: 70, critical: 85 },
  memory: { warning: 75, critical: 90 },
  network: { warning: 80, critical: 95 },
  disk: { warning: 80, critical: 92 },
} as const satisfies TAlertLimits;

export const ServerAlertLimitsSchema = z.object({
  /** The limits in force. */
  limits: AlertLimitsSchema,
  /** True when the server has no limits of its own. */
  isDefault: z.boolean(),
});
export type TServerAlertLimits = z.infer<typeof ServerAlertLimitsSchema>;

/** `limits: null` goes back to the defaults. */
export const UpdateAlertLimitsBodySchema = z.object({
  limits: AlertLimitsSchema.nullable(),
});

// ==========================================
// 2. Metric Schemas
// ==========================================
export const MetricSchema = z.object({
  id: z.string(),
  serverId: z.string(),
  timestamp: DateTimeSchema,
  cpuUsage: z.number(),
  memoryUsage: z.number(),
  networkUsage: z.number(),
  diskUsage: z.number(),
});

export type TMetricSchema = z.infer<typeof MetricSchema>;

const percentage = z.number().min(0).max(100);

export const CreateMetricBodySchema = z.object({
  serverId: z.string(),
  cpuUsage: percentage,
  memoryUsage: percentage,
  networkUsage: percentage,
  diskUsage: percentage,
});

export type TCreateMetricBodySchema = z.infer<typeof CreateMetricBodySchema>;

export const GetMetricsQuerySchema = z.object({
  serverId: z.string().optional(),
  ...limitOffset,
});

export type TGetMetricsQuerySchema = z.infer<typeof GetMetricsQuerySchema>;

export const GetLatestMetricsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(1000).default(24),
});

/**
 * How far back a metric history goes, and the length of one step in it. Steps
 * are longer than the agent's 60 seconds, so each one gets a reading.
 */
export const METRIC_HISTORY_RANGES = {
  "1h": { seconds: 60 * 60, stepSeconds: 2 * 60 },
  "24h": { seconds: 24 * 60 * 60, stepSeconds: 15 * 60 },
  "7d": { seconds: 7 * 24 * 60 * 60, stepSeconds: 2 * 60 * 60 },
  "30d": { seconds: 30 * 24 * 60 * 60, stepSeconds: 8 * 60 * 60 },
} as const;

export const MetricHistoryRangeSchema = z.enum(["1h", "24h", "7d", "30d"]);
export type TMetricHistoryRange = z.infer<typeof MetricHistoryRangeSchema>;

export const GetMetricHistoryQuerySchema = z.object({
  range: MetricHistoryRangeSchema.default("24h"),
});

const MetricValuesSchema = z.object({
  cpuUsage: z.number(),
  memoryUsage: z.number(),
  networkUsage: z.number(),
  diskUsage: z.number(),
});

/** The readings of one step. Steps without readings are left out. */
export const MetricHistoryPointSchema = z.object({
  /** When the step starts. */
  timestamp: DateTimeSchema,
  average: MetricValuesSchema,
  peak: MetricValuesSchema,
});
export type TMetricHistoryPoint = z.infer<typeof MetricHistoryPointSchema>;

export const MetricHistorySchema = z.object({
  range: MetricHistoryRangeSchema,
  stepSeconds: z.number(),
  /** Oldest first. */
  points: z.array(MetricHistoryPointSchema),
});
export type TMetricHistory = z.infer<typeof MetricHistorySchema>;

// ==========================================
// 3. Alert Schemas
// ==========================================
export const AlertSchema = z.object({
  id: z.string(),
  serverId: z.string(),
  type: z.string(),
  message: z.string(),
  severity: AlertSeveritySchema,
  status: AlertStatusSchema,
  createdAt: DateTimeSchema,
  resolvedAt: DateTimeSchema.nullable(),
  userId: z.string().nullable(),
  server: ServerSchema.optional(),
});

export type TAlertSchema = z.infer<typeof AlertSchema>;

export const CreateAlertBodySchema = z.object({
  serverId: z.string(),
  type: z.string().min(1),
  message: z.string().min(1),
  severity: AlertSeveritySchema,
  status: AlertStatusSchema.default("OPEN"),
});

export type TCreateAlertBodySchema = z.infer<typeof CreateAlertBodySchema>;

export const UpdateAlertBodySchema = z.object({
  status: AlertStatusSchema.optional(),
  message: z.string().min(1).optional(),
  severity: AlertSeveritySchema.optional(),
});

export type TUpdateAlertBodySchema = z.infer<typeof UpdateAlertBodySchema>;

export const GetAlertsQuerySchema = z.object({
  serverId: z.string().optional(),
  severity: AlertSeveritySchema.optional(),
  status: AlertStatusSchema.optional(),
  ...limitOffset,
});

export type TGetAlertsQuerySchema = z.infer<typeof GetAlertsQuerySchema>;

// A server together with its most recent metrics and alerts.
export const ServerWithRelationsSchema = ServerSchema.extend({
  metrics: z.array(MetricSchema).optional(),
  alerts: z.array(AlertSchema.omit({ server: true })).optional(),
});

export type TServerWithRelationsSchema = z.infer<
  typeof ServerWithRelationsSchema
>;

// ==========================================
// 4. Webhook Schemas
// ==========================================
export const WebhookSchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string(),
  events: z.string(),
  isActive: z.boolean(),
  createdAt: DateTimeSchema,
  updatedAt: DateTimeSchema,
});

export type TWebhookSchema = z.infer<typeof WebhookSchema>;

/** What a webhook can be told about. */
export const WEBHOOK_EVENTS = [
  "critical",
  "warning",
  "unusual",
  "offline",
  "recovered",
] as const;
export type TWebhookEvent = (typeof WEBHOOK_EVENTS)[number];

/**
 * The events in a webhook's comma-separated `events`. "all" is every event.
 * Anything else that names no event is from before events could be chosen and
 * means critical alerts, including offline servers, and their recovery.
 */
export const webhookEvents = (events: string): TWebhookEvent[] => {
  const names = events.split(",").map((name) => name.trim());
  if (names.includes("all")) return [...WEBHOOK_EVENTS];
  const chosen = WEBHOOK_EVENTS.filter((event) => names.includes(event));
  return chosen.length > 0 ? chosen : ["critical", "offline", "recovered"];
};

const WebhookEventsSchema = z.string().refine(
  (events) =>
    events
      .split(",")
      .map((name) => name.trim())
      .every(
        (name) =>
          name === "all" ||
          name === "critical_alert" ||
          (WEBHOOK_EVENTS as readonly string[]).includes(name),
      ),
  { message: `Use "all" or some of: ${WEBHOOK_EVENTS.join(", ")}` },
);

export const CreateWebhookBodySchema = z.object({
  name: z.string().trim().min(1).max(100),
  /** Slack and Discord webhook URLs get messages in their own format. */
  url: z.string().url(),
  /** "all", or a comma-separated choice of WEBHOOK_EVENTS. */
  events: WebhookEventsSchema,
  isActive: z.boolean().default(true),
});

export type TCreateWebhookBodySchema = z.infer<typeof CreateWebhookBodySchema>;

export const UpdateWebhookBodySchema = CreateWebhookBodySchema.partial();

export type TUpdateWebhookBodySchema = z.infer<typeof UpdateWebhookBodySchema>;

// ==========================================
// 5. Response envelopes
// ==========================================
export const ServerResponseSchema = envelope(ServerWithRelationsSchema);
export type TServerResponseSchema = z.infer<typeof ServerResponseSchema>;
export const ServersListResponseSchema = listEnvelope(
  ServerWithRelationsSchema,
);
export type TServersListResponseSchema = z.infer<
  typeof ServersListResponseSchema
>;

export const AlertLimitsResponseSchema = envelope(ServerAlertLimitsSchema);
export type TAlertLimitsResponseSchema = z.infer<
  typeof AlertLimitsResponseSchema
>;

export const MetricResponseSchema = envelope(MetricSchema);
export type TMetricResponseSchema = z.infer<typeof MetricResponseSchema>;
export const MetricsListResponseSchema = listEnvelope(MetricSchema);
export type TMetricsListResponseSchema = z.infer<
  typeof MetricsListResponseSchema
>;
export const LatestMetricsResponseSchema = listEnvelope(MetricSchema).extend({
  count: z.number(),
});
export type TLatestMetricsResponseSchema = z.infer<
  typeof LatestMetricsResponseSchema
>;
export const MetricHistoryResponseSchema = envelope(MetricHistorySchema);
export type TMetricHistoryResponseSchema = z.infer<
  typeof MetricHistoryResponseSchema
>;
export const CreateMetricResponseSchema = envelope(
  MetricSchema.extend({ alerts: z.array(AlertSchema) }),
);
export type TCreateMetricResponseSchema = z.infer<
  typeof CreateMetricResponseSchema
>;

export const AlertResponseSchema = envelope(AlertSchema);
export type TAlertResponseSchema = z.infer<typeof AlertResponseSchema>;
export const AlertsListResponseSchema = listEnvelope(AlertSchema);
export type TAlertsListResponseSchema = z.infer<
  typeof AlertsListResponseSchema
>;

export const WebhookResponseSchema = envelope(WebhookSchema);
export type TWebhookResponseSchema = z.infer<typeof WebhookResponseSchema>;
export const WebhooksListResponseSchema = listEnvelope(WebhookSchema);
export type TWebhooksListResponseSchema = z.infer<
  typeof WebhooksListResponseSchema
>;

// ==========================================
// Agent keys
// ==========================================
/** Returned once, when a key is created. Only its hash is stored. */
export const AgentKeySchema = z.object({
  key: z.string(),
  prefix: z.string(),
  server: ServerSchema,
});

export type TAgentKeySchema = z.infer<typeof AgentKeySchema>;

export const AgentKeyResponseSchema = envelope(AgentKeySchema);
export type TAgentKeyResponseSchema = z.infer<typeof AgentKeyResponseSchema>;

/** A reading sent by an agent: the key identifies the server. */
export const AgentMetricBodySchema = CreateMetricBodySchema.omit({
  serverId: true,
});

export type TAgentMetricBodySchema = z.infer<typeof AgentMetricBodySchema>;
