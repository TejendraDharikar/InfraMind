import { Server as SocketServer } from "socket.io";
import { Server as HttpServer } from "http";
import { sessionFromSocketToken, sessionFromToken } from "./middleware/auth";
import { readCookie, SESSION_COOKIE } from "./services/auth";

let io: SocketServer | null = null;

export const initSocket = (httpServer: HttpServer, corsOrigin: string) => {
  io = new SocketServer(httpServer, {
    cors: { origin: corsOrigin, credentials: true },
  });

  // Only signed-in users receive live updates. In production the frontend
  // (Vercel) and backend (Render) are different sites, so the browser can't
  // send the session cookie here: it passes a short-lived token from
  // POST /api/auth/socket-token as `auth.token`. The cookie still works when
  // both share an origin (local dev, tests).
  //
  // Each connection joins its organisation's room, and events go only to that
  // room, so members never see another organisation's data. Switching
  // organisation means reconnecting with a new token.
  io.use(async (socket, next) => {
    try {
      const session =
        (await sessionFromSocketToken(socket.handshake.auth?.token)) ??
        (await sessionFromToken(
          readCookie(socket.handshake.headers.cookie, SESSION_COOKIE),
        ));
      if (!session?.membership) {
        return next(new Error("Authentication required"));
      }
      socket.data.userId = session.user.id;
      socket.data.organizationId = session.membership.organizationId;
      await socket.join([
        organizationRoom(session.membership.organizationId),
        userRoom(session.user.id),
      ]);
      next();
    } catch (err) {
      next(err as Error);
    }
  });

  io.on("connection", (socket) => {
    console.log(`📡 WebSocket connected: ${socket.id}`);
    socket.on("disconnect", () => {
      console.log(`🔌 WebSocket disconnected: ${socket.id}`);
    });
  });

  return io;
};

export type SocketEvent =
  | "new_metric"
  | "new_alert"
  | "alert_updated"
  | "alert_deleted"
  | "server_updated"
  | "server_deleted";

const organizationRoom = (organizationId: string) => `org:${organizationId}`;
const userRoom = (userId: string) => `user:${userId}`;

/**
 * Closes every live connection of one user, e.g. after a password change ends
 * their sessions. Each must reconnect with a fresh socket token, which only a
 * still-valid session can get. A no-op when sockets are not running.
 */
export const disconnectUser = (userId: string) => {
  io?.in(userRoom(userId)).disconnectSockets(true);
};

/** Closes every live connection to one organisation, once it is deleted. */
export const disconnectOrganization = (organizationId: string) => {
  io?.in(organizationRoom(organizationId)).disconnectSockets(true);
};

/**
 * Sends an event to the members of one organisation who are connected.
 * A no-op when sockets are not running (e.g. tests).
 */
export const emit = (
  organizationId: string,
  event: SocketEvent,
  payload: unknown,
) => {
  io?.to(organizationRoom(organizationId)).emit(event, payload);
};
