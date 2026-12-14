import type { NextFunction, Request, Response } from "express";
import type { Server, User } from "@prisma/client";
import { hasRole, type RouteAccess } from "@inframind/contract";
import prisma from "../db";
import { agentKeyFromHeader, hashAgentKey } from "../services/agent-keys";
import {
  SESSION_COOKIE,
  verifySession,
  verifySocketToken,
} from "../services/auth";

export type SessionUser = Omit<User, "passwordHash">;
export type AgentServer = Omit<Server, "agentKeyHash">;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
      /** The server whose agent key authenticated this request. */
      agentServer?: AgentServer;
    }
  }
}

const findUser = (userId: string | null) =>
  userId ? prisma.user.findUnique({ where: { id: userId } }) : null;

/** Loads the user for a session token, or null if invalid or the user is gone. */
export const userFromToken = async (token: string | undefined) =>
  findUser(token ? verifySession(token) : null);

/** Loads the user for a socket handshake token, or null. */
export const userFromSocketToken = async (token: unknown) =>
  findUser(typeof token === "string" ? verifySocketToken(token) : null);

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
      const user = await userFromToken(req.cookies?.[SESSION_COOKIE]);
      if (user) req.user = user;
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
  req: { user?: SessionUser; agentServer?: AgentServer; tsRestRoute: object },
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
  if (rule.minRole && !hasRole(req.user.role, rule.minRole)) {
    res.status(403).json({
      success: false,
      error: `Requires the ${rule.minRole} role or higher`,
    });
    return;
  }
  next();
};

/** The signed-in user inside a handler whose route is not public. */
export const currentUser = (req: Request): SessionUser => {
  if (!req.user) {
    throw new Error("currentUser() called on an unauthenticated route");
  }
  return req.user;
};

/** The server an agent route was called for (see `{ agent: true }`). */
export const currentAgentServer = (req: Request): AgentServer => {
  if (!req.agentServer) {
    throw new Error("currentAgentServer() called on a non-agent route");
  }
  return req.agentServer;
};
