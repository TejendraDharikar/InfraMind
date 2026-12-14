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

export const signSession = (userId: string): string =>
  jwt.sign({}, env.jwtSecret, {
    subject: userId,
    expiresIn: env.sessionTtlSeconds,
    algorithm: "HS256",
  });

/** The user id in a valid session token, or null. */
export const verifySession = (token: string): string | null => {
  try {
    const payload = jwt.verify(token, env.jwtSecret, {
      algorithms: ["HS256"],
    });
    // Session tokens carry no audience; anything that does (a socket token)
    // is not a session.
    if (typeof payload !== "object" || payload.aud !== undefined) return null;
    return payload.sub ?? null;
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

export const signSocketToken = (userId: string): string =>
  jwt.sign({}, env.jwtSecret, {
    subject: userId,
    audience: SOCKET_AUDIENCE,
    expiresIn: SOCKET_TOKEN_TTL_SECONDS,
    algorithm: "HS256",
  });

/** The user id in a valid socket token, or null. */
export const verifySocketToken = (token: string): string | null => {
  try {
    const payload = jwt.verify(token, env.jwtSecret, {
      algorithms: ["HS256"],
      audience: SOCKET_AUDIENCE,
    });
    return typeof payload === "object" && payload.sub ? payload.sub : null;
  } catch {
    return null;
  }
};

export const startSession = (res: Response, userId: string) => {
  res.cookie(SESSION_COOKIE, signSession(userId), {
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
