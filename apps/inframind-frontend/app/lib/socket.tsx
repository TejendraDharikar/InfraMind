"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { io, type Socket } from "socket.io-client";
import type { Alert, Metric, Server } from "./api";

/** Where the browser reaches the backend directly (Socket.io, API docs). */
export const BACKEND_PUBLIC_URL =
  process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:5000";

/** Events the backend broadcasts, with their payloads. */
export interface SocketEvents {
  new_metric: Metric;
  new_alert: Alert;
  alert_updated: Alert;
  alert_deleted: string;
  server_updated: Server;
  server_deleted: string;
}

export type SocketStatus = "connecting" | "live" | "offline";

const SocketContext = createContext<{
  socket: Socket | null;
  status: SocketStatus;
}>({ socket: null, status: "offline" });

/**
 * One shared connection for the signed-in app. The browser sends the session
 * cookie with the handshake (`withCredentials`); the backend refuses
 * connections without a valid session.
 */
export function SocketProvider({ children }: { children: React.ReactNode }) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [status, setStatus] = useState<SocketStatus>("connecting");

  useEffect(() => {
    const connection = io(BACKEND_PUBLIC_URL, { withCredentials: true });
    setSocket(connection);
    connection.on("connect", () => setStatus("live"));
    connection.on("disconnect", () => setStatus("offline"));
    connection.on("connect_error", () => setStatus("offline"));
    return () => {
      connection.disconnect();
    };
  }, []);

  return (
    <SocketContext.Provider value={{ socket, status }}>
      {children}
    </SocketContext.Provider>
  );
}

export const useSocketStatus = () => useContext(SocketContext).status;

/**
 * Runs `handler` for every `event`. Always calls the latest handler, and
 * removes only its own listener on unmount.
 */
export function useSocketEvent<E extends keyof SocketEvents>(
  event: E,
  handler: (payload: SocketEvents[E]) => void,
) {
  const { socket } = useContext(SocketContext);
  const latest = useRef(handler);
  latest.current = handler;

  useEffect(() => {
    if (!socket) return;
    const listener = (payload: SocketEvents[E]) => latest.current(payload);
    socket.on(event as string, listener);
    return () => {
      socket.off(event as string, listener);
    };
  }, [socket, event]);
}
