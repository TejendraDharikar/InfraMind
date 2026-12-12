import express from 'express';
import { Prisma } from '@prisma/client';

const model = () => ({
  findMany: jest.fn(),
  findUnique: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
  count: jest.fn(),
  aggregate: jest.fn(),
});

/** Stand-in for the Prisma client; wired up via jest.mock('../db') in each suite. */
export const prismaMock = {
  user: model(),
  project: model(),
  subscription: model(),
  server: model(),
  metric: model(),
  alert: model(),
  webhook: model(),
};

export const buildApp = () => {
  // Required lazily so jest.mock('../db') is in place first.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const router = require('../router').default;
  const app = express();
  app.use(express.json());
  app.use('/api', router);
  return app;
};

export const prismaError = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError(`Prisma error ${code}`, {
    code,
    clientVersion: 'test',
    meta,
  });

const now = new Date('2026-12-01T10:00:00.000Z');
export const ISO = now.toISOString();

export const fixtures = {
  user: {
    id: 'u1',
    email: 'admin@inframind.io',
    name: 'Admin',
    role: 'SUPER_ADMIN' as const,
    createdAt: now,
  },
  project: { id: 'p1', name: 'Core', ownerId: 'u1', createdAt: now },
  subscription: {
    id: 'sub1',
    userId: 'u1',
    plan: 'PRO' as const,
    status: 'ACTIVE',
    startedAt: now,
    endsAt: null,
  },
  server: {
    id: 's1',
    name: 'web-prod-01',
    hostName: '10.0.1.10',
    status: 'ONLINE' as const,
    createdAt: now,
    updatedAt: now,
    userId: null,
    projectId: null,
  },
  metric: {
    id: 'm1',
    serverId: 's1',
    timestamp: now,
    cpuUsage: 40,
    memoryUsage: 50,
    networkUsage: 10,
    diskUsage: 30,
  },
  alert: {
    id: 'a1',
    serverId: 's1',
    type: 'cpu',
    message: 'CPU high',
    severity: 'WARNING' as const,
    status: 'OPEN' as const,
    createdAt: now,
    resolvedAt: null,
    userId: null,
  },
  webhook: {
    id: 'w1',
    name: 'Slack',
    url: 'https://hooks.example.com/abc',
    events: 'all',
    isActive: true,
    createdAt: now,
    updatedAt: now,
  },
};
