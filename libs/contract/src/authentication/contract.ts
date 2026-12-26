import { initContract } from "@ts-rest/core";
import { access, commonErrorResponses, MessageResponseSchema } from "../common";
import {
  ChangePasswordBodySchema,
  DeleteAccountBodySchema,
  LoginBodySchema,
  RegisterBodySchema,
  ResetPasswordBodySchema,
  SessionResponseSchema,
  SocketTokenResponseSchema,
} from "./schema";

const c = initContract();

export const authenticationContract = c.router(
  {
    register: {
      method: "POST",
      path: "/auth/register",
      body: RegisterBodySchema,
      responses: { 201: SessionResponseSchema },
      metadata: access({ public: true }),
      summary:
        "Create an account and its own organisation (as owner), and start a session",
    },
    login: {
      method: "POST",
      path: "/auth/login",
      body: LoginBodySchema,
      responses: { 200: SessionResponseSchema },
      metadata: access({ public: true }),
      summary: "Start a session (sets the session cookie)",
    },
    logout: {
      method: "POST",
      path: "/auth/logout",
      body: c.noBody(),
      responses: { 200: MessageResponseSchema },
      metadata: access({ public: true }),
      summary: "End the session (clears the session cookie)",
    },
    me: {
      method: "GET",
      path: "/auth/me",
      responses: { 200: SessionResponseSchema },
      metadata: access({ signedIn: true }),
      summary: "The signed-in user",
    },
    changePassword: {
      method: "PUT",
      path: "/auth/password",
      body: ChangePasswordBodySchema,
      responses: { 200: MessageResponseSchema },
      metadata: access({ signedIn: true }),
      summary:
        "Change your own password (needs the current one; rate-limited like login)",
    },
    deleteAccount: {
      method: "DELETE",
      path: "/auth/account",
      body: DeleteAccountBodySchema,
      responses: { 200: MessageResponseSchema },
      metadata: access({ signedIn: true }),
      summary:
        "Delete your own account, and organisations only you belong to (needs your password; rate-limited like login)",
    },
    resetPassword: {
      method: "POST",
      path: "/auth/password-reset",
      body: ResetPasswordBodySchema,
      responses: { 200: MessageResponseSchema },
      metadata: access({ public: true }),
      summary:
        "Choose a new password with a reset link (works once; rate-limited like login)",
    },
    socketToken: {
      method: "POST",
      path: "/auth/socket-token",
      body: c.noBody(),
      responses: { 200: SocketTokenResponseSchema },
      summary:
        "A short-lived token for the Socket.io handshake (pass as auth.token)",
    },
  },
  { commonResponses: commonErrorResponses },
);
