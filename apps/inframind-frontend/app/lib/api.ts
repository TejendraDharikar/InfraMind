import { initClient } from "@ts-rest/core";
import {
  contract,
  type TAlertLimits,
  type TAlertSchema,
  type TAgentKeySchema,
  type TCreateServerBodySchema,
  type TCreateUserBodySchema,
  type TCreateWebhookBodySchema,
  type TDashboardSummarySchema,
  type TGetAlertsQuerySchema,
  type TLoginBodySchema,
  type TMetricHistory,
  type TMetricHistoryRange,
  type TMetricSchema,
  type TPasswordResetLinkSchema,
  type TProjectSchema,
  type TRegisterBodySchema,
  type TServerAlertLimits,
  type TServerWithRelationsSchema,
  type TSessionOrganizationSchema,
  type TSessionSchema,
  type TUpdateAlertBodySchema,
  type TUpdateServerBodySchema,
  type TUpdateUserBodySchema,
  type TUpdateWebhookBodySchema,
  type TUserSchema,
  type TWebhookSchema,
} from "@inframind/contract";

// Types come straight from the shared contract, so they always match the API.
export type Server = TServerWithRelationsSchema;
export type Metric = TMetricSchema;
export type MetricHistory = TMetricHistory;
export type MetricHistoryRange = TMetricHistoryRange;
export type Alert = TAlertSchema;
export type AlertLimits = TAlertLimits;
export type ServerAlertLimits = TServerAlertLimits;
export type DashboardSummary = TDashboardSummarySchema;
export type Project = TProjectSchema;
export type Webhook = TWebhookSchema;
/** A member of the current organisation (Users page). */
export type User = TUserSchema;
export type PasswordResetLink = TPasswordResetLinkSchema;
/** The signed-in user, their current organisation and role, and all their organisations. */
export type Session = TSessionSchema;
export type SessionOrganization = TSessionOrganizationSchema;
export type AgentKey = TAgentKeySchema;
export type {
  TAlertSeverity as AlertSeverity,
  TAlertStatus as AlertStatus,
  TRole as Role,
  TServerStatus as ServerStatus,
} from "@inframind/contract";

/**
 * Typed client generated from the contract. Requests go to /api on this
 * origin; next.config.js proxies them to the backend, so the session cookie
 * stays first-party.
 */
export const client = initClient(contract, {
  baseUrl: "/api",
  baseHeaders: {},
  credentials: "include",
});

/** A non-2xx response, carrying the API's `{ error, details }` body. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// ---------------------------------------------------------------- 401 events

type Listener = () => void;
const unauthorizedListeners = new Set<Listener>();

/** Called whenever any request comes back 401 (session missing or expired). */
export const onUnauthorized = (listener: Listener) => {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
};

type SuccessBody<R> = Extract<R, { status: 200 | 201 }> extends { body: infer B }
  ? B
  : never;

/** Resolves to the body of a 2xx response; throws ApiError for anything else. */
export async function unwrap<R extends { status: number; body: unknown }>(
  request: Promise<R>,
): Promise<SuccessBody<R>> {
  const res = await request;
  if (res.status >= 200 && res.status < 300) return res.body as SuccessBody<R>;

  const body = (res.body ?? {}) as { error?: unknown; details?: unknown };
  const message =
    typeof body.error === "string"
      ? body.error
      : res.status >= 500
        ? "The Inframind API is unavailable. Please try again."
        : `Request failed (${res.status})`;

  if (res.status === 401) unauthorizedListeners.forEach((listener) => listener());
  throw new ApiError(res.status, message, body.details);
}

/** A readable message for any error thrown by the api helpers. */
export const errorMessage = (error: unknown) => {
  if (error instanceof ApiError) {
    const issues = (error.details as { body?: { message: string }[] } | undefined)
      ?.body;
    return issues?.length ? issues.map((i) => i.message).join(". ") : error.message;
  }
  if (error instanceof TypeError) return "Can't reach the Inframind API.";
  return error instanceof Error ? error.message : "Something went wrong.";
};

// ------------------------------------------------------------------- helpers

const data = <T extends { data: unknown }>(body: T) => body.data as T["data"];

export const api = {
  // Session
  me: () => unwrap(client.authentication.me()).then(data),
  login: (body: TLoginBodySchema) =>
    unwrap(client.authentication.login({ body })).then(data),
  register: (body: TRegisterBodySchema) =>
    unwrap(client.authentication.register({ body })).then(data),
  logout: () => unwrap(client.authentication.logout()),
  resetPassword: (token: string, newPassword: string) =>
    unwrap(client.authentication.resetPassword({ body: { token, newPassword } })),
  changePassword: (currentPassword: string, newPassword: string) =>
    unwrap(
      client.authentication.changePassword({
        body: { currentPassword, newPassword },
      }),
    ),
  /** Deletes the signed-in account for good. */
  deleteAccount: (password: string) =>
    unwrap(client.authentication.deleteAccount({ body: { password } })),
  // Organisations: creating or switching one also switches the session to it.
  createOrganization: (name: string) =>
    unwrap(client.organizations.createOrganization({ body: { name } })).then(
      data,
    ),
  switchOrganization: (id: string) =>
    unwrap(client.organizations.switchOrganization({ params: { id } })).then(
      data,
    ),
  renameOrganization: (name: string) =>
    unwrap(
      client.organizations.updateCurrentOrganization({ body: { name } }),
    ).then(data),

  leaveOrganization: () =>
    unwrap(client.organizations.leaveCurrentOrganization()).then(data),
  deleteOrganization: (confirmName: string) =>
    unwrap(
      client.organizations.deleteCurrentOrganization({ body: { confirmName } }),
    ).then(data),

  /** A short-lived token for the Socket.io handshake (see lib/socket.tsx). */
  socketToken: () =>
    unwrap(client.authentication.socketToken()).then(data),

  // Dashboard
  getDashboardSummary: () =>
    unwrap(client.dashboard.getDashboardSummary()).then(data),

  // Servers and metrics
  getServers: () =>
    unwrap(client.inframind.getServers({ query: { limit: 1000 } })).then(data),
  createServer: (body: TCreateServerBodySchema) =>
    unwrap(client.inframind.createServer({ body })).then(data),
  updateServer: (id: string, body: TUpdateServerBodySchema) =>
    unwrap(client.inframind.updateServer({ params: { id }, body })).then(data),
  deleteServer: (id: string) =>
    unwrap(client.inframind.deleteServer({ params: { id } })).then(data),
  createAgentKey: (id: string) =>
    unwrap(client.inframind.createAgentKey({ params: { id } })).then(data),
  revokeAgentKey: (id: string) =>
    unwrap(client.inframind.revokeAgentKey({ params: { id } })).then(data),
  getAlertLimits: (id: string) =>
    unwrap(client.inframind.getAlertLimits({ params: { id } })).then(data),
  /** `null` goes back to the default limits. */
  updateAlertLimits: (id: string, limits: AlertLimits | null) =>
    unwrap(client.inframind.updateAlertLimits({ params: { id }, body: { limits } })).then(data),
  getLatestMetrics: (serverId: string, limit = 24) =>
    unwrap(
      client.inframind.getLatestServerMetrics({
        params: { serverId },
        query: { limit },
      }),
    ).then(data),
  getMetricHistory: (serverId: string, range: MetricHistoryRange) =>
    unwrap(
      client.inframind.getServerMetricHistory({
        params: { serverId },
        query: { range },
      }),
    ).then(data),

  // Projects
  getProjects: () => unwrap(client.projects.getProjects()).then(data),
  createProject: (name: string) =>
    unwrap(client.projects.createProject({ body: { name } })).then(data),
  renameProject: (id: string, name: string) =>
    unwrap(
      client.projects.updateProject({ params: { id }, body: { name } }),
    ).then(data),
  deleteProject: (id: string) =>
    unwrap(client.projects.deleteProject({ params: { id } })).then(data),

  // Alerts
  getAlerts: (query: Partial<TGetAlertsQuerySchema> = {}) =>
    unwrap(client.inframind.getAlerts({ query })).then(data),
  updateAlert: (id: string, body: TUpdateAlertBodySchema) =>
    unwrap(client.inframind.updateAlert({ params: { id }, body })).then(data),

  // Webhooks (ADMIN)
  getWebhooks: () => unwrap(client.inframind.getWebhooks()).then(data),
  createWebhook: (body: TCreateWebhookBodySchema) =>
    unwrap(client.inframind.createWebhook({ body })).then(data),
  updateWebhook: (id: string, body: TUpdateWebhookBodySchema) =>
    unwrap(client.inframind.updateWebhook({ params: { id }, body })).then(data),
  toggleWebhook: (id: string) =>
    unwrap(
      client.inframind.toggleWebhook({ params: { id } }),
    ).then(data),
  testWebhook: (id: string) =>
    unwrap(client.inframind.testWebhook({ params: { id } })),
  deleteWebhook: (id: string) =>
    unwrap(client.inframind.deleteWebhook({ params: { id } })).then(data),

  // Users (ADMIN)
  getUsers: () => unwrap(client.users.getUsers()).then(data),
  createPasswordReset: (id: string) =>
    unwrap(client.users.createPasswordReset({ params: { id } })).then(data),
  createUser: (body: TCreateUserBodySchema) =>
    unwrap(client.users.createUser({ body })).then(data),
  updateUser: (id: string, body: TUpdateUserBodySchema) =>
    unwrap(client.users.updateUser({ params: { id }, body })).then(data),
  deleteUser: (id: string) =>
    unwrap(client.users.deleteUser({ params: { id } })).then(data),
};
