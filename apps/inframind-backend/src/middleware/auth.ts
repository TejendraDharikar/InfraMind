import type { NextFunction, Request, Response } from "express";
import type { Membership, Organization, Server, User } from "@prisma/client";
import { hasRole, type RouteAccess } from "@inframind/contract";
import prisma from "../db";
import { agentKeyFromHeader, hashAgentKey } from "../services/agent-keys";
import {
  SESSION_COOKIE,
  verifySession,
  verifySocketToken,
  type SessionClaims,
} from "../services/auth";

export type SessionUser = Omit<User, "passwordHash">;
export type AgentServer = Omit<Server, "agentKeyHash">;
export type CurrentMembership = Membership & { organization: Organization };

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
      /** The user's membership in their current organisation, if any. */
      membership?: CurrentMembership;
      /** The server whose agent key authenticated this request. */
      agentServer?: AgentServer;
    }
  }
}

/**
 * The user's membership in `organizationId`, or, when that organisation is
 * not given or no longer theirs, their oldest membership. Null when they
 * belong to no organisation.
 */
export const findMembership = async (
  userId: string,
  organizationId: string | null,
): Promise<CurrentMembership | null> =>
  (organizationId
    ? await prisma.membership.findUnique({
        where: { userId_organizationId: { userId, organizationId } },
        include: { organization: true },
      })
    : null) ??
  prisma.membership.findFirst({
    where: { userId },
    orderBy: { createdAt: "asc" },
    include: { organization: true },
  });

export interface Session {
  user: SessionUser;
  membership: CurrentMembership | null;
}

const loadSession = async (
  claims: SessionClaims | null,
): Promise<Session | null> => {
  if (!claims) return null;
  const user = await prisma.user.findUnique({ where: { id: claims.userId } });
  // A token signed before the last password change is no longer valid.
  if (!user || user.sessionVersion !== claims.sessionVersion) return null;
  return {
    user,
    membership: await findMembership(user.id, claims.organizationId),
  };
};

/** Loads the session for a session token, or null if invalid or the user is gone. */
export const sessionFromToken = async (token: string | undefined) =>
  loadSession(token ? verifySession(token) : null);

/** Loads the session for a socket handshake token, or null. */
export const sessionFromSocketToken = async (token: unknown) =>
  loadSession(typeof token === "string" ? verifySocketToken(token) : null);

/**
 * Attaches `req.user` when the request carries a valid session cookie, and
 * `req.agentServer` when it carries a valid agent key.
 * Never rejects: `authorize` decides what each route needs.
 */
export const authenticate = async (
  req: Request,
  _res: Response,
  next: NextFunction,
) => {
  try {
    const agentKey = agentKeyFromHeader(req.headers.authorization);
    if (agentKey) {
      const server = await prisma.server.findUnique({
        where: { agentKeyHash: hashAgentKey(agentKey) },
      });
      if (server) req.agentServer = server;
    } else {
      const session = await sessionFromToken(req.cookies?.[SESSION_COOKIE]);
      if (session) {
        req.user = session.user;
        if (session.membership) req.membership = session.membership;
      }
    }
    next();
  } catch (err) {
    next(err);
  }
};

/**
 * Enforces the `RouteAccess` metadata declared on each contract route.
 * Runs as ts-rest global middleware, so it sees which route matched.
 */
export const authorize = (
  // Structural types: ts-rest's per-route Request/Response generics differ for
  // every contract, and this only needs the matched route and the user.
  req: {
    user?: SessionUser;
    membership?: CurrentMembership;
    agentServer?: AgentServer;
    tsRestRoute: object;
  },
  res: { status(code: number): { json(body: unknown): unknown } },
  next: NextFunction,
) => {
  const { metadata } = req.tsRestRoute as { metadata?: RouteAccess };
  const rule = metadata ?? {};
  if (rule.public) return next();

  // Agent routes take an agent key only; a session doesn't count.
  if (rule.agent) {
    if (req.agentServer) return next();
    res
      .status(401)
      .json({ success: false, error: "A valid agent key is required" });
    return;
  }

  if (!req.user) {
    res.status(401).json({ success: false, error: "Authentication required" });
    return;
  }
  if (rule.signedIn) return next();

  if (!req.membership) {
    res.status(403).json({
      success: false,
      error: "Create or join an organisation first",
    });
    return;
  }
  if (rule.minRole && !hasRole(req.membership.role, rule.minRole)) {
    res.status(403).json({
      success: false,
      error: `Requires the ${rule.minRole} role or higher`,
    });
    return;
  }
  next();
};

/** The parts of a request the helpers below read (any ts-rest request has them). */
type AuthedRequest = {
  user?: SessionUser;
  membership?: CurrentMembership;
  agentServer?: AgentServer;
};

/** The signed-in user inside a handler whose route is not public. */
export const currentUser = (req: AuthedRequest): SessionUser => {
  if (!req.user) {
    throw new Error("currentUser() called on an unauthenticated route");
  }
  return req.user;
};

/**
 * The signed-in member inside a handler for a route that needs an
 * organisation (any route without `public`, `signedIn` or `agent`).
 * Every query a handler makes is scoped to `organizationId`.
 */
export const currentMember = (req: AuthedRequest) => {
  const user = currentUser(req);
  if (!req.membership) {
    throw new Error(
      "currentMember() called on a route without an organisation",
    );
  }
  return {
    user,
    role: req.membership.role,
    organizationId: req.membership.organizationId,
    organization: req.membership.organization,
  };
};

export type Member = ReturnType<typeof currentMember>;

/** The server an agent route was called for (see `{ agent: true }`). */
export const currentAgentServer = (req: AuthedRequest): AgentServer => {
  if (!req.agentServer) {
    throw new Error("currentAgentServer() called on a non-agent route");
  }
  return req.agentServer;
};
