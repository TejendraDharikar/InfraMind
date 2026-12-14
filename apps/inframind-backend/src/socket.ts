import { Server as SocketServer } from "socket.io";
import { Server as HttpServer } from "http";
import { userFromSocketToken, userFromToken } from "./middleware/auth";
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
  io.use(async (socket, next) => {
    try {
      const user =
        (await userFromSocketToken(socket.handshake.auth?.token)) ??
        (await userFromToken(
          readCookie(socket.handshake.headers.cookie, SESSION_COOKIE),
        ));
      if (!user) return next(new Error("Authentication required"));
      socket.data.userId = user.id;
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

/** Broadcast to every connected client. A no-op when sockets are not running (e.g. tests). */
export const emit = (event: SocketEvent, payload: unknown) => {
  io?.emit(event, payload);
};
