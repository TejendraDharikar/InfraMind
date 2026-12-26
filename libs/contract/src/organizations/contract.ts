import { initContract } from "@ts-rest/core";
import { access, commonErrorResponses } from "../common";
import { SessionResponseSchema } from "../authentication/schema";
import {
  CreateOrganizationBodySchema,
  DeleteOrganizationBodySchema,
  OrganizationResponseSchema,
  UpdateOrganizationBodySchema,
} from "./schema";

const c = initContract();

/**
 * The signed-in user's organisations. The list of them, with the user's role
 * in each, comes with the session (`GET /auth/me`).
 */
export const organizationsContract = c.router(
  {
    createOrganization: {
      method: "POST",
      path: "/organizations",
      body: CreateOrganizationBodySchema,
      responses: { 201: SessionResponseSchema },
      metadata: access({ signedIn: true }),
      summary:
        "Create an organisation owned by the signed-in user, and switch to it",
    },
    switchOrganization: {
      method: "POST",
      path: "/organizations/:id/switch",
      body: c.noBody(),
      responses: { 200: SessionResponseSchema },
      metadata: access({ signedIn: true }),
      summary: "Make one of the user's organisations the current one",
    },
    updateCurrentOrganization: {
      method: "PUT",
      path: "/organizations/current",
      body: UpdateOrganizationBodySchema,
      responses: { 200: OrganizationResponseSchema },
      metadata: access({ minRole: "ADMIN" }),
      summary: "Rename the current organisation",
    },
    leaveCurrentOrganization: {
      method: "POST",
      path: "/organizations/current/leave",
      body: c.noBody(),
      responses: { 200: SessionResponseSchema },
      metadata: access({ minRole: "VIEWER" }),
      summary:
        "Leave the current organisation and switch to another; its only SUPER_ADMIN can't",
    },
    deleteCurrentOrganization: {
      method: "DELETE",
      path: "/organizations/current",
      body: DeleteOrganizationBodySchema,
      responses: { 200: SessionResponseSchema },
      metadata: access({ minRole: "SUPER_ADMIN" }),
      summary:
        "Delete the current organisation and everything in it, and switch to another",
    },
  },
  { commonResponses: commonErrorResponses },
);
