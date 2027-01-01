import express, { ErrorRequestHandler, Response, Router } from "express";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import {
  createExpressEndpoints,
  initServer,
  RequestValidationError,
} from "@ts-rest/express";
import { Prisma } from "@prisma/client";
import { contract } from "@inframind/contract";
import { authenticate, authorize } from "./middleware/auth";
import * as agent from "./controllers/agent";
import * as alerts from "./controllers/alerts";
import * as auth from "./controllers/auth";
import * as dashboard from "./controllers/dashboard";
import * as metrics from "./controllers/metrics";
import * as organizations from "./controllers/organizations";
import * as projects from "./controllers/projects";
import * as servers from "./controllers/servers";
import * as subscriptions from "./controllers/subscriptions";
import * as users from "./controllers/users";
import * as webhooks from "./controllers/webhooks";

/**
 * Implements the shared contract from @inframind/contract.
 * Every route is declared there; this file only wires controllers to it.
 * Who may call each route is declared there too, as route metadata.
 * The `client` sub-contract (OTP registration draft) is not served yet.
 */
const s = initServer();

const authRouter = s.router(contract.authentication, {
  register: auth.register,
  login: auth.login,
  logout: auth.logout,
  me: auth.me,
  changePassword: auth.changePassword,
  deleteAccount: auth.deleteAccount,
  resetPassword: auth.resetPassword,
  socketToken: auth.socketToken,
});

const inframindRouter = s.router(contract.inframind, {
  getServers: servers.getServers,
  getServerById: servers.getServerById,
  createServer: servers.createServer,
  updateServer: servers.updateServer,
  deleteServer: servers.deleteServer,
  getAlertLimits: servers.getAlertLimits,
  updateAlertLimits: servers.updateAlertLimits,
  createAgentKey: servers.createAgentKey,
  revokeAgentKey: servers.revokeAgentKey,

  getMetrics: metrics.getMetrics,
  getMetricById: metrics.getMetricById,
  createMetric: metrics.createMetric,
  getLatestServerMetrics: metrics.getLatestServerMetrics,
  getServerMetricHistory: metrics.getServerMetricHistory,

  getAlerts: alerts.getAlerts,
  getAlertById: alerts.getAlertById,
  createAlert: alerts.createAlert,
  updateAlert: alerts.updateAlert,
  deleteAlert: alerts.deleteAlert,

  getWebhooks: webhooks.getWebhooks,
  createWebhook: webhooks.createWebhook,
  updateWebhook: webhooks.updateWebhook,
  toggleWebhook: webhooks.toggleWebhook,
  testWebhook: webhooks.testWebhook,
  deleteWebhook: webhooks.deleteWebhook,
});

const organizationsRouter = s.router(contract.organizations, {
  createOrganization: organizations.createOrganization,
  switchOrganization: organizations.switchOrganization,
  updateCurrentOrganization: organizations.updateCurrentOrganization,
  leaveCurrentOrganization: organizations.leaveCurrentOrganization,
  deleteCurrentOrganization: organizations.deleteCurrentOrganization,
});

const agentRouter = s.router(contract.agent, {
  reportMetrics: agent.reportMetrics,
});

const dashboardRouter = s.router(contract.dashboard, {
  getDashboardSummary: dashboard.getDashboardSummary,
});

const usersRouter = s.router(contract.users, {
  getUsers: users.getUsers,
  getUserById: users.getUserById,
  createUser: users.createUser,
  updateUser: users.updateUser,
  deleteUser: users.deleteUser,
  createPasswordReset: users.createPasswordReset,
});

const projectsRouter = s.router(contract.projects, {
  getProjects: projects.getProjects,
  getProjectById: projects.getProjectById,
  createProject: projects.createProject,
  updateProject: projects.updateProject,
  deleteProject: projects.deleteProject,
});

const subscriptionsRouter = s.router(contract.subscriptions, {
  getSubscriptions: subscriptions.getSubscriptions,
  createSubscription: subscriptions.createSubscription,
  cancelSubscription: subscriptions.cancelSubscription,
});

/** Request validation failures → 400 in the shared ErrorSchema shape. */
const onValidationError = (
  err: RequestValidationError,
  _req: unknown,
  res: Response,
) => {
  res.status(400).json({
    success: false,
    error: "Validation failed",
    details: {
      pathParams: err.pathParams?.issues,
      query: err.query?.issues,
      body: err.body?.issues,
    },
  });
};

const endpointOptions = {
  logInitialization: false,
  // Enforces each route's access metadata (public / signed in / minRole / agent).
  globalMiddleware: [authorize],
  // Reject (500) any response that drifts from the contract, and strip
  // fields the contract does not declare.
  responseValidation: true,
  requestValidationErrorHandler: onValidationError,
};

/** Maps thrown errors to the shared ErrorSchema shape. */
// Express recognises error handlers by their 4-argument signature.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case "P2025": // record to update/delete does not exist
        res.status(404).json({ success: false, error: "Record not found" });
        return;
      case "P2002": // unique constraint
        res.status(409).json({
          success: false,
          error: "A record with that value already exists",
          details: err.meta?.target,
        });
        return;
      case "P2003": // foreign key constraint
        res.status(400).json({
          success: false,
          error: "This would break a link to a related record",
          details: err.meta?.field_name,
        });
        return;
    }
  }
  console.error("Unhandled error:", err);
  res.status(500).json({ success: false, error: "Internal server error" });
};

/** Slows down password guessing (login, register, password change and reset, account deletion): 20 attempts per 15 minutes per client IP. */
const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.AUTH_RATE_LIMIT) || 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      error: "Too many attempts, please try again later",
    });
  },
});

const router: Router = express.Router();

router.use(cookieParser());
router.use(authenticate);
router.use(
  [
    "/auth/login",
    "/auth/register",
    "/auth/password",
    "/auth/password-reset",
    "/auth/account",
  ],
  authRateLimit,
);

createExpressEndpoints(contract.agent, agentRouter, router, endpointOptions);

createExpressEndpoints(
  contract.authentication,
  authRouter,
  router,
  endpointOptions,
);

createExpressEndpoints(
  contract.inframind,
  inframindRouter,
  router,
  endpointOptions,
);
createExpressEndpoints(
  contract.dashboard,
  dashboardRouter,
  router,
  endpointOptions,
);
createExpressEndpoints(
  contract.organizations,
  organizationsRouter,
  router,
  endpointOptions,
);
createExpressEndpoints(contract.users, usersRouter, router, endpointOptions);
createExpressEndpoints(
  contract.projects,
  projectsRouter,
  router,
  endpointOptions,
);
createExpressEndpoints(
  contract.subscriptions,
  subscriptionsRouter,
  router,
  endpointOptions,
);

router.use(errorHandler);

export default router;
