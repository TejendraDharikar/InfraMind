import jwt from "jsonwebtoken";
import type { CookieOptions, Response } from "express";
import { env } from "../config/env";

export const SESSION_COOKIE = "inframind_session";

const cookieOptions: CookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: env.isProduction,
  path: "/",
};

/**
 * Who a token is for: the user, and the organisation they are working in.
 * `organizationId` is a preference, not a grant: membership is checked on
 * every request, so a removed member loses access at once.
 */
export interface SessionClaims {
  userId: string;
  organizationId: string | null;
  /** Must equal the user's current sessionVersion, or the token is stale. */
  sessionVersion: number;
}

/** Whom a token is signed for. */
export interface TokenSubject {
  id: string;
  sessionVersion: number;
}

const claimsFrom = (payload: string | jwt.JwtPayload): SessionClaims | null =>
  typeof payload === "object" && payload.sub
    ? {
        userId: payload.sub,
        organizationId: typeof payload.org === "string" ? payload.org : null,
        // Tokens signed before session versions existed count as version 0.
        sessionVersion: typeof payload.sv === "number" ? payload.sv : 0,
      }
    : null;

export const signSession = (
  user: TokenSubject,
  organizationId: string | null = null,
): string =>
  jwt.sign({ org: organizationId, sv: user.sessionVersion }, env.jwtSecret, {
    subject: user.id,
    expiresIn: env.sessionTtlSeconds,
    algorithm: "HS256",
  });

/** The claims in a valid session token, or null. */
export const verifySession = (token: string): SessionClaims | null => {
  try {
    const payload = jwt.verify(token, env.jwtSecret, {
      algorithms: ["HS256"],
    });
    // Session tokens carry no audience; anything that does (a socket token)
    // is not a session.
    if (typeof payload !== "object" || payload.aud !== undefined) return null;
    return claimsFrom(payload);
  } catch {
    return null;
  }
};

/**
 * Socket.io handshake tokens. The browser fetches one through the proxied API
 * (where the session cookie is first-party) and hands it to the backend's own
 * origin, which never sees that cookie. Short-lived: it only has to survive
 * the trip to `io.connect`, and reconnects fetch a fresh one.
 */
const SOCKET_AUDIENCE = "inframind:socket";
export const SOCKET_TOKEN_TTL_SECONDS = 60;

export const signSocketToken = (
  user: TokenSubject,
  organizationId: string,
): string =>
  jwt.sign({ org: organizationId, sv: user.sessionVersion }, env.jwtSecret, {
    subject: user.id,
    audience: SOCKET_AUDIENCE,
    expiresIn: SOCKET_TOKEN_TTL_SECONDS,
    algorithm: "HS256",
  });

/** The claims in a valid socket token, or null. */
export const verifySocketToken = (token: string): SessionClaims | null => {
  try {
    return claimsFrom(
      jwt.verify(token, env.jwtSecret, {
        algorithms: ["HS256"],
        audience: SOCKET_AUDIENCE,
      }),
    );
  } catch {
    return null;
  }
};

/** Sets the session cookie. Called again to switch organisation. */
export const startSession = (
  res: Response,
  user: TokenSubject,
  organizationId: string | null,
) => {
  res.cookie(SESSION_COOKIE, signSession(user, organizationId), {
    ...cookieOptions,
    maxAge: env.sessionTtlSeconds * 1000,
  });
};

export const endSession = (res: Response) => {
  res.clearCookie(SESSION_COOKIE, cookieOptions);
};

/** Reads one cookie from a raw Cookie header (used for socket handshakes). */
export const readCookie = (header: string | undefined, name: string) => {
  for (const part of header?.split(";") ?? []) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
};
