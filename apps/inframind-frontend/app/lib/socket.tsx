"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { io, type Socket } from "socket.io-client";
import { api, type Alert, type Metric, type Server } from "./api";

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
 * Hands the backend a short-lived socket token. The session cookie belongs to
 * this origin (the API is proxied through it), so a browser connecting to the
 * backend's own origin, as in production, can't send it. Socket.io calls this
 * before every connection attempt, so reconnects get a fresh token. If the
 * token can't be fetched, the handshake goes without one and the backend
 * falls back to the cookie, which works when both share a site (local dev).
 */
const socketAuth = (cb: (data: object) => void) => {
  api.socketToken().then(
    ({ token }) => cb({ token }),
    () => cb({}),
  );
};

/**
 * One shared connection for the signed-in app. The backend refuses
 * connections without a valid socket token or session cookie.
 */
export function SocketProvider({ children }: { children: React.ReactNode }) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [status, setStatus] = useState<SocketStatus>("connecting");

  useEffect(() => {
    const connection = io(BACKEND_PUBLIC_URL, {
      auth: socketAuth,
      withCredentials: true,
    });
    setSocket(connection);
    connection.on("connect", () => setStatus("live"));
    connection.on("disconnect", (reason) => {
      setStatus("offline");
      // The backend closes a user's connections when their password changes.
      // Socket.io doesn't retry those by itself, so try once: this browser has
      // a fresh session and gets back in; any other session gets a 401 for its
      // socket token, which signs it out.
      if (reason === "io server disconnect") connection.connect();
    });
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
