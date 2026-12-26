import { initContract } from "@ts-rest/core";
import { access, commonErrorResponses, MessageResponseSchema } from "../common";
import {
  AgentKeyResponseSchema,
  AlertLimitsResponseSchema,
  AlertResponseSchema,
  AlertsListResponseSchema,
  CreateAlertBodySchema,
  CreateMetricBodySchema,
  CreateMetricResponseSchema,
  CreateServerBodySchema,
  CreateWebhookBodySchema,
  GetAlertsQuerySchema,
  GetLatestMetricsQuerySchema,
  GetMetricHistoryQuerySchema,
  GetMetricsQuerySchema,
  GetServersQuerySchema,
  LatestMetricsResponseSchema,
  MetricHistoryResponseSchema,
  MetricResponseSchema,
  MetricsListResponseSchema,
  ServerResponseSchema,
  ServersListResponseSchema,
  UpdateAlertBodySchema,
  UpdateAlertLimitsBodySchema,
  UpdateServerBodySchema,
  UpdateWebhookBodySchema,
  WebhookResponseSchema,
  WebhooksListResponseSchema,
} from "./schema";

const c = initContract();

export const inframindContract = c.router(
  {
    // ==========================================
    // Servers
    // ==========================================
    getServers: {
      method: "GET",
      path: "/servers",
      query: GetServersQuerySchema,
      responses: { 200: ServersListResponseSchema },
      summary: "List servers with their latest metric",
    },
    getServerById: {
      method: "GET",
      path: "/servers/:id",
      responses: { 200: ServerResponseSchema },
      summary: "Get a server with recent metrics and alerts",
    },
    createServer: {
      method: "POST",
      metadata: access({ minRole: "MEMBER" }),
      path: "/servers",
      body: CreateServerBodySchema,
      responses: { 201: ServerResponseSchema },
      summary: "Create a server",
    },
    updateServer: {
      method: "PUT",
      metadata: access({ minRole: "MEMBER" }),
      path: "/servers/:id",
      body: UpdateServerBodySchema,
      responses: { 200: ServerResponseSchema },
      summary: "Update a server",
    },
    deleteServer: {
      method: "DELETE",
      metadata: access({ minRole: "MEMBER" }),
      path: "/servers/:id",
      responses: { 200: ServerResponseSchema },
      summary: "Delete a server and its metrics and alerts",
    },
    getAlertLimits: {
      method: "GET",
      path: "/servers/:id/alert-limits",
      responses: { 200: AlertLimitsResponseSchema },
      summary: "The usage limits at which a server raises alerts",
    },
    updateAlertLimits: {
      method: "PUT",
      metadata: access({ minRole: "MEMBER" }),
      path: "/servers/:id/alert-limits",
      body: UpdateAlertLimitsBodySchema,
      responses: { 200: AlertLimitsResponseSchema },
      summary: "Set a server's own alert limits, or go back to the defaults",
    },
    createAgentKey: {
      method: "POST",
      metadata: access({ minRole: "MEMBER" }),
      path: "/servers/:id/agent-key",
      body: c.noBody(),
      responses: { 201: AgentKeyResponseSchema },
      summary:
        "Create an agent key for a server, replacing any existing one. The key is only shown in this response.",
    },
    revokeAgentKey: {
      method: "DELETE",
      metadata: access({ minRole: "MEMBER" }),
      path: "/servers/:id/agent-key",
      responses: { 200: ServerResponseSchema },
      summary: "Revoke a server's agent key",
    },

    // ==========================================
    // Metrics
    // ==========================================
    getMetrics: {
      method: "GET",
      path: "/metrics",
      query: GetMetricsQuerySchema,
      responses: { 200: MetricsListResponseSchema },
      summary: "List metrics, newest first",
    },
    getMetricById: {
      method: "GET",
      path: "/metrics/:id",
      responses: { 200: MetricResponseSchema },
      summary: "Get a metric",
    },
    createMetric: {
      method: "POST",
      metadata: access({ minRole: "MEMBER" }),
      path: "/metrics",
      body: CreateMetricBodySchema,
      responses: { 201: CreateMetricResponseSchema },
      summary: "Record a metric and raise alerts for any anomalies",
    },
    getLatestServerMetrics: {
      method: "GET",
      path: "/metrics/server/:serverId/latest",
      query: GetLatestMetricsQuerySchema,
      responses: { 200: LatestMetricsResponseSchema },
      summary: "Latest metrics for a server, oldest first",
    },
    getServerMetricHistory: {
      method: "GET",
      path: "/metrics/server/:serverId/history",
      query: GetMetricHistoryQuerySchema,
      responses: { 200: MetricHistoryResponseSchema },
      summary: "Average and peak usage of a server over time, oldest first",
    },

    // ==========================================
    // Alerts
    // ==========================================
    getAlerts: {
      method: "GET",
      path: "/alerts",
      query: GetAlertsQuerySchema,
      responses: { 200: AlertsListResponseSchema },
      summary: "List alerts, newest first",
    },
    getAlertById: {
      method: "GET",
      path: "/alerts/:id",
      responses: { 200: AlertResponseSchema },
      summary: "Get an alert",
    },
    createAlert: {
      method: "POST",
      metadata: access({ minRole: "MEMBER" }),
      path: "/alerts",
      body: CreateAlertBodySchema,
      responses: { 201: AlertResponseSchema },
      summary: "Create an alert",
    },
    updateAlert: {
      method: "PUT",
      metadata: access({ minRole: "MEMBER" }),
      path: "/alerts/:id",
      body: UpdateAlertBodySchema,
      responses: { 200: AlertResponseSchema },
      summary: "Update an alert; resolving it sets resolvedAt",
    },
    deleteAlert: {
      method: "DELETE",
      metadata: access({ minRole: "MEMBER" }),
      path: "/alerts/:id",
      responses: { 200: AlertResponseSchema },
      summary: "Delete an alert",
    },

    // ==========================================
    // Webhooks
    // ==========================================
    getWebhooks: {
      method: "GET",
      path: "/webhooks",
      responses: { 200: WebhooksListResponseSchema },
      metadata: access({ minRole: "ADMIN" }),
      summary: "List webhooks",
    },
    createWebhook: {
      method: "POST",
      metadata: access({ minRole: "ADMIN" }),
      path: "/webhooks",
      body: CreateWebhookBodySchema,
      responses: { 201: WebhookResponseSchema },
      summary: "Create a webhook",
    },
    updateWebhook: {
      method: "PUT",
      metadata: access({ minRole: "ADMIN" }),
      path: "/webhooks/:id",
      body: UpdateWebhookBodySchema,
      responses: { 200: WebhookResponseSchema },
      summary: "Update a webhook",
    },
    toggleWebhook: {
      method: "PUT",
      metadata: access({ minRole: "ADMIN" }),
      path: "/webhooks/:id/toggle",
      body: c.noBody(),
      responses: { 200: WebhookResponseSchema },
      summary: "Flip a webhook between active and inactive",
    },
    testWebhook: {
      method: "POST",
      metadata: access({ minRole: "ADMIN" }),
      path: "/webhooks/:id/test",
      body: c.noBody(),
      responses: { 200: MessageResponseSchema },
      summary:
        "Send a sample alert to a webhook now; 400 with the reason if it isn't delivered",
    },
    deleteWebhook: {
      method: "DELETE",
      metadata: access({ minRole: "ADMIN" }),
      path: "/webhooks/:id",
      responses: { 200: WebhookResponseSchema },
      summary: "Delete a webhook",
    },
  },
  { commonResponses: commonErrorResponses },
);
