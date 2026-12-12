import { initContract } from "@ts-rest/core";
import { access, commonErrorResponses, MessageResponseSchema } from "../common";
import {
  LoginBodySchema,
  RegisterBodySchema,
  SessionResponseSchema,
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
      summary: "Create a MEMBER account and start a session",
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
      summary: "The signed-in user",
    },
  },
  { commonResponses: commonErrorResponses },
);
