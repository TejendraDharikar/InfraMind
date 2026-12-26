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
import { api, ApiError, errorMessage, onUnauthorized, type Role, type Session } from "./api";

type AuthState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "signed-in"; user: Session }
  | { status: "unreachable"; message: string };

interface AuthContextValue {
  state: AuthState;
  user: Session | null;
  /** True when signed in with at least `minRole` in the current organisation. */
  can: (minRole: Role) => boolean;
  login: (email: string, password: string) => Promise<Session>;
  register: (
    email: string,
    password: string,
    name?: string,
    organizationName?: string,
  ) => Promise<Session>;
  /** Makes another of the user's organisations current, then reloads into it. */
  switchOrganization: (id: string) => Promise<void>;
  /** Creates an organisation the user owns, then reloads into it. */
  createOrganization: (name: string) => Promise<void>;
  /** Leaves the current organisation, then reloads into another one. */
  leaveOrganization: () => Promise<void>;
  /** Deletes the current organisation, then reloads into another one. */
  deleteOrganization: (confirmName: string) => Promise<void>;
  /** Deletes the account for good, then goes to the home page. */
  deleteAccount: (password: string) => Promise<void>;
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
      can: (minRole) => !!user?.role && hasRole(user.role, minRole),
      login: async (email, password) => {
        const signedIn = await api.login({ email, password });
        setState({ status: "signed-in", user: signedIn });
        return signedIn;
      },
      register: async (email, password, name, organizationName) => {
        const created = await api.register({ email, password, name, organizationName });
        setState({ status: "signed-in", user: created });
        return created;
      },
      // A full reload drops every page's data and the live-update connection,
      // so nothing from the previous organisation stays on screen.
      switchOrganization: async (id) => {
        await api.switchOrganization(id);
        window.location.assign("/");
      },
      createOrganization: async (name) => {
        await api.createOrganization(name);
        window.location.assign("/");
      },
      leaveOrganization: async () => {
        await api.leaveOrganization();
        window.location.assign("/");
      },
      deleteOrganization: async (confirmName) => {
        await api.deleteOrganization(confirmName);
        window.location.assign("/");
      },
      deleteAccount: async (password) => {
        await api.deleteAccount(password);
        window.location.assign("/");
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
