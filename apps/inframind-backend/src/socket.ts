import { Server as SocketServer } from 'socket.io';
import { Server as HttpServer } from 'http';

let io: SocketServer | null = null;

export const initSocket = (httpServer: HttpServer, corsOrigin: string) => {
  io = new SocketServer(httpServer, {
    cors: { origin: corsOrigin, credentials: true },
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
