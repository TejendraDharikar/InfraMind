import express, { ErrorRequestHandler, Response, Router } from 'express';
import {
  createExpressEndpoints,
  initServer,
  RequestValidationError,
} from '@ts-rest/express';
import { Prisma } from '@prisma/client';
import { contract } from '@inframind/contract';
import * as alerts from './controllers/alerts';
import * as dashboard from './controllers/dashboard';
import * as metrics from './controllers/metrics';
import * as projects from './controllers/projects';
import * as servers from './controllers/servers';
import * as subscriptions from './controllers/subscriptions';
import * as users from './controllers/users';
import * as webhooks from './controllers/webhooks';

/**
 * Implements the shared contract from @inframind/contract.
 * Every route is declared there; this file only wires controllers to it.
 * The `authentication` and `client` sub-contracts arrive with auth (Phase 2).
 */
const s = initServer();

const inframindRouter = s.router(contract.inframind, {
  getServers: servers.getServers,
  getServerById: servers.getServerById,
  createServer: servers.createServer,
  updateServer: servers.updateServer,
  deleteServer: servers.deleteServer,

  getMetrics: metrics.getMetrics,
  getMetricById: metrics.getMetricById,
  createMetric: metrics.createMetric,
  getLatestServerMetrics: metrics.getLatestServerMetrics,

  getAlerts: alerts.getAlerts,
  getAlertById: alerts.getAlertById,
  createAlert: alerts.createAlert,
  updateAlert: alerts.updateAlert,
  deleteAlert: alerts.deleteAlert,

  getWebhooks: webhooks.getWebhooks,
  createWebhook: webhooks.createWebhook,
  updateWebhook: webhooks.updateWebhook,
  toggleWebhook: webhooks.toggleWebhook,
  deleteWebhook: webhooks.deleteWebhook,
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
    error: 'Validation failed',
    details: {
      pathParams: err.pathParams?.issues,
      query: err.query?.issues,
      body: err.body?.issues,
    },
  });
};

const endpointOptions = {
  logInitialization: false,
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
      case 'P2025': // record to update/delete does not exist
        res.status(404).json({ success: false, error: 'Record not found' });
        return;
      case 'P2002': // unique constraint
        res.status(409).json({
          success: false,
          error: 'A record with that value already exists',
          details: err.meta?.target,
        });
        return;
      case 'P2003': // foreign key points nowhere
        res.status(400).json({
          success: false,
          error: 'Referenced record does not exist',
          details: err.meta?.field_name,
        });
        return;
    }
  }
  console.error('Unhandled error:', err);
  res.status(500).json({ success: false, error: 'Internal server error' });
};

const router: Router = express.Router();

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
