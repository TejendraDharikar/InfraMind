import express, { type Express } from "express";
import supertest from "supertest";
import { Prisma, type Role } from "@prisma/client";

const model = () => ({
  findMany: jest.fn(),
  findUnique: jest.fn(),
  findFirst: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
  count: jest.fn(),
  aggregate: jest.fn(),
  groupBy: jest.fn(),
  updateMany: jest.fn(),
  upsert: jest.fn(),
  deleteMany: jest.fn(),
});

/** Stand-in for the Prisma client; wired up via jest.mock('../db') in each suite. */
export const prismaMock = {
  organization: model(),
  membership: model(),
  passwordReset: model(),
  user: model(),
  project: model(),
  subscription: model(),
  server: model(),
  metric: model(),
  alert: model(),
  webhook: model(),
  $queryRaw: jest.fn(),
  $executeRaw: jest.fn(),
  /** Runs a transaction callback against the mock itself (set by useUserDirectory). */
  $transaction: jest.fn(),
};

export const buildApp = () => {
  // Required lazily so jest.mock('../db') is in place first.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const router = require("../router").default;
  const app = express();
  app.use(express.json());
  app.use("/api", router);
  return app;
};

// ------------------------------------------------------------------ sessions

const joined = new Date("2026-11-01T00:00:00.000Z");

/** The organisation every test account belongs to. */
export const ORG = {
  id: "org1",
  name: "Acme",
  createdAt: joined,
};

const account = (id: string, role: Role) => ({
  id,
  email: `${id}@inframind.io`,
  name: id,
  createdAt: joined,
  sessionVersion: 0,
  /** Their role in ORG (a membership, not a column of the user). */
  role,
});

/** One signed-in member of ORG per role. */
export const accounts = {
  superAdmin: account("super", "SUPER_ADMIN"),
  admin: account("admin", "ADMIN"),
  member: account("member", "MEMBER"),
  viewer: account("viewer", "VIEWER"),
};

/** An account as the database stores it: no role (roles live on memberships). */
type Account = ReturnType<typeof account> & { passwordHash?: string };
const stored = (account: Account) => {
  const { role, ...user } = account;
  void role; // roles are not stored on users
  return user;
};

/** The current mock implementation, which useUserDirectory always sets. */
export const implementationOf = <T extends jest.Mock>(mock: T) => {
  const implementation = mock.getMockImplementation();
  if (!implementation) throw new Error("Call useUserDirectory() first");
  return implementation;
};

/** A membership row for `user` in ORG, as Prisma returns it with includes. */
export const membershipOf = (user: Account, role: Role = user.role) => ({
  id: `mbr_${user.id}`,
  userId: user.id,
  organizationId: ORG.id,
  role,
  createdAt: joined,
  organization: ORG,
  user: stored(user),
});

/**
 * Makes user and membership lookups answer from `accounts` plus `extra`:
 * every account is a member of ORG with its `role`. Session lookups and
 * controller lookups both go through these.
 * Call in beforeEach: jest resets mock implementations between tests.
 */
export const useUserDirectory = (...extra: Account[]) => {
  // `extra` first, so it can stand in for a default account (e.g. with a password).
  const directory: Account[] = [...extra, ...Object.values(accounts)];
  const find = (id?: string, email?: string) =>
    directory.find(
      (u) =>
        (id !== undefined && u.id === id) ||
        (email !== undefined && u.email === email),
    );
  prismaMock.$transaction.mockImplementation(async (run) => run(prismaMock));
  prismaMock.user.findUnique.mockImplementation(
    async ({ where }: { where: { id?: string; email?: string } }) => {
      const user = find(where.id, where.email);
      return user ? stored(user) : null;
    },
  );
  prismaMock.membership.findUnique.mockImplementation(
    async ({
      where,
    }: {
      where: {
        userId_organizationId: { userId: string; organizationId: string };
      };
    }) => {
      const { userId, organizationId } = where.userId_organizationId;
      const user = find(userId);
      return user && organizationId === ORG.id ? membershipOf(user) : null;
    },
  );
  prismaMock.membership.findFirst.mockImplementation(
    async ({ where }: { where: { userId: string } }) => {
      const user = find(where.userId);
      return user ? membershipOf(user) : null;
    },
  );
  prismaMock.membership.findMany.mockImplementation(
    async ({ where }: { where: { userId?: string } }) => {
      if (where.userId === undefined) return [];
      const user = find(where.userId);
      return user ? [membershipOf(user)] : [];
    },
  );
};

/** Whom to sign a token for: a user id, at a session version (default 0). */
export const subject = (id: string, sessionVersion = 0) => ({
  id,
  sessionVersion,
});

export const sessionCookie = (
  userId: string,
  organizationId: string | null = ORG.id,
  sessionVersion = 0,
) => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { SESSION_COOKIE, signSession } = require("../services/auth");
  return `${SESSION_COOKIE}=${signSession(subject(userId, sessionVersion), organizationId)}`;
};

/** A supertest client, signed in as `user` when given. */
export const clientFor = (app: Express, user?: { id: string }) => {
  const agent = supertest.agent(app);
  if (user) agent.set("Cookie", sessionCookie(user.id));
  return agent;
};

export const prismaError = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError(`Prisma error ${code}`, {
    code,
    clientVersion: "test",
    meta,
  });

const now = new Date("2026-12-01T10:00:00.000Z");
export const ISO = now.toISOString();

export const fixtures = {
  user: {
    id: "u1",
    email: "admin@inframind.io",
    name: "Admin",
    createdAt: now,
  },
  project: {
    id: "p1",
    name: "Core",
    organizationId: "org1",
    ownerId: "u1",
    createdAt: now,
  },
  subscription: {
    id: "sub1",
    organizationId: "org1",
    plan: "PRO" as const,
    status: "ACTIVE",
    startedAt: now,
    endsAt: null,
  },
  server: {
    id: "s1",
    name: "web-prod-01",
    hostName: "10.0.1.10",
    status: "ONLINE" as const,
    createdAt: now,
    updatedAt: now,
    organizationId: "org1",
    userId: null,
    projectId: null,
    agentKeyPrefix: null,
    lastSeenAt: null,
  },
  metric: {
    id: "m1",
    serverId: "s1",
    timestamp: now,
    cpuUsage: 40,
    memoryUsage: 50,
    networkUsage: 10,
    diskUsage: 30,
  },
  alert: {
    id: "a1",
    serverId: "s1",
    type: "cpu",
    message: "CPU high",
    severity: "WARNING" as const,
    status: "OPEN" as const,
    createdAt: now,
    resolvedAt: null,
    userId: null,
  },
  webhook: {
    id: "w1",
    organizationId: "org1",
    name: "Slack",
    url: "https://hooks.example.com/abc",
    events: "all",
    isActive: true,
    createdAt: now,
    updatedAt: now,
  },
};
