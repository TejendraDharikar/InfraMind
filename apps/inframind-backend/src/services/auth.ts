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
