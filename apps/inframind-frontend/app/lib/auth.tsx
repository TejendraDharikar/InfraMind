"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { hasRole } from "@inframind/contract";
import { api, ApiError, errorMessage, onUnauthorized, type Role, type User } from "./api";

type AuthState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "signed-in"; user: User }
  | { status: "unreachable"; message: string };

interface AuthContextValue {
  state: AuthState;
  user: User | null;
  /** True when signed in with at least `minRole`. */
  can: (minRole: Role) => boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (email: string, password: string, name?: string) => Promise<User>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Knows who is signed in. The session itself lives in an httpOnly cookie. */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });

  const refresh = useCallback(async () => {
    try {
      setState({ status: "signed-in", user: await api.me() });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setState({ status: "signed-out" });
      } else {
        setState({ status: "unreachable", message: errorMessage(error) });
      }
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Any 401 anywhere means the session is gone.
  useEffect(
    () => onUnauthorized(() => setState({ status: "signed-out" })),
    [],
  );

  const value = useMemo<AuthContextValue>(() => {
    const user = state.status === "signed-in" ? state.user : null;
    return {
      state,
      user,
      can: (minRole) => !!user && hasRole(user.role, minRole),
      login: async (email, password) => {
        const signedIn = await api.login({ email, password });
        setState({ status: "signed-in", user: signedIn });
        return signedIn;
      },
      register: async (email, password, name) => {
        const created = await api.register({ email, password, name });
        setState({ status: "signed-in", user: created });
        return created;
      },
      logout: async () => {
        await api.logout().catch(() => undefined);
        setState({ status: "signed-out" });
      },
      refresh,
    };
  }, [state, refresh]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>");
  return value;
}

/** Only same-site paths are allowed as a post-login destination. */
export const safeNextPath = (next: string | null) =>
  next && next.startsWith("/") && !next.startsWith("//") ? next : "/";

/**
 * Leaves the sign-in screens with a full page load. A client-side navigation
 * could reuse a route prefetched while signed out, which middleware answered
 * with a redirect back to /login.
 */
export const enterApp = (path: string) => {
  window.location.replace(path);
};
