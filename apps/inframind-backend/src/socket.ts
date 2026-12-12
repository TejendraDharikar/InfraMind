import { Server as SocketServer } from 'socket.io';
import { Server as HttpServer } from 'http';
import { userFromToken } from './middleware/auth';
import { readCookie, SESSION_COOKIE } from './services/auth';

let io: SocketServer | null = null;

export const initSocket = (httpServer: HttpServer, corsOrigin: string) => {
  io = new SocketServer(httpServer, {
    cors: { origin: corsOrigin, credentials: true },
  });

  // Only signed-in users receive live updates. Browsers send the session
  // cookie when the client connects with `withCredentials: true`.
  io.use(async (socket, next) => {
    try {
      const token = readCookie(socket.handshake.headers.cookie, SESSION_COOKIE);
      const user = await userFromToken(token);
      if (!user) return next(new Error('Authentication required'));
      socket.data.userId = user.id;
      next();
    } catch (err) {
      next(err as Error);
    }
  });

  io.on('connection', (socket) => {
    console.log(`📡 WebSocket connected: ${socket.id}`);
    socket.on('disconnect', () => {
      console.log(`🔌 WebSocket disconnected: ${socket.id}`);
    });
  });

  return io;
};

export type SocketEvent =
  | 'new_metric'
  | 'new_alert'
  | 'alert_updated'
  | 'alert_deleted'
  | 'server_updated'
  | 'server_deleted';

/** Broadcast to every connected client. A no-op when sockets are not running (e.g. tests). */
export const emit = (event: SocketEvent, payload: unknown) => {
  io?.emit(event, payload);
};
