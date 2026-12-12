import { initContract } from "@ts-rest/core";
import { commonErrorResponses } from "../common";
import {
  AlertResponseSchema,
  AlertsListResponseSchema,
  CreateAlertBodySchema,
  CreateMetricBodySchema,
  CreateMetricResponseSchema,
  CreateServerBodySchema,
  CreateWebhookBodySchema,
  GetAlertsQuerySchema,
  GetLatestMetricsQuerySchema,
  GetMetricsQuerySchema,
  GetServersQuerySchema,
  LatestMetricsResponseSchema,
  MetricResponseSchema,
  MetricsListResponseSchema,
  ServerResponseSchema,
  ServersListResponseSchema,
  UpdateAlertBodySchema,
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
      path: "/servers",
      body: CreateServerBodySchema,
      responses: { 201: ServerResponseSchema },
      summary: "Create a server",
    },
    updateServer: {
      method: "PUT",
      path: "/servers/:id",
      body: UpdateServerBodySchema,
      responses: { 200: ServerResponseSchema },
      summary: "Update a server",
    },
    deleteServer: {
      method: "DELETE",
      path: "/servers/:id",
      responses: { 200: ServerResponseSchema },
      summary: "Delete a server and its metrics and alerts",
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
      path: "/alerts",
      body: CreateAlertBodySchema,
      responses: { 201: AlertResponseSchema },
      summary: "Create an alert",
    },
    updateAlert: {
      method: "PUT",
      path: "/alerts/:id",
      body: UpdateAlertBodySchema,
      responses: { 200: AlertResponseSchema },
      summary: "Update an alert; resolving it sets resolvedAt",
    },
    deleteAlert: {
      method: "DELETE",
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
      summary: "List webhooks",
    },
    createWebhook: {
      method: "POST",
      path: "/webhooks",
      body: CreateWebhookBodySchema,
      responses: { 201: WebhookResponseSchema },
      summary: "Create a webhook",
    },
    updateWebhook: {
      method: "PUT",
      path: "/webhooks/:id",
      body: UpdateWebhookBodySchema,
      responses: { 200: WebhookResponseSchema },
      summary: "Update a webhook",
    },
    toggleWebhook: {
      method: "PUT",
      path: "/webhooks/:id/toggle",
      body: c.noBody(),
      responses: { 200: WebhookResponseSchema },
      summary: "Flip a webhook between active and inactive",
    },
    deleteWebhook: {
      method: "DELETE",
      path: "/webhooks/:id",
      responses: { 200: WebhookResponseSchema },
      summary: "Delete a webhook",
    },
  },
  { commonResponses: commonErrorResponses },
);
