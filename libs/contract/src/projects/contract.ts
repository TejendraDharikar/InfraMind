import { initContract } from "@ts-rest/core";
import { access, commonErrorResponses } from "../common";
import {
  CreateProjectBodySchema,
  ProjectResponseSchema,
  ProjectsListResponseSchema,
  UpdateProjectBodySchema,
} from "./schema";

const c = initContract();

export const projectsContract = c.router(
  {
    getProjects: {
      method: "GET",
      path: "/projects",
      responses: { 200: ProjectsListResponseSchema },
      summary: "List projects with their owner",
    },
    getProjectById: {
      method: "GET",
      path: "/projects/:id",
      responses: { 200: ProjectResponseSchema },
      summary: "Get a project",
    },
    createProject: {
      method: "POST",
      path: "/projects",
      body: CreateProjectBodySchema,
      responses: { 201: ProjectResponseSchema },
      metadata: access({ minRole: "MEMBER" }),
      summary: "Create a project owned by the signed-in user",
    },
    updateProject: {
      method: "PUT",
      path: "/projects/:id",
      body: UpdateProjectBodySchema,
      responses: { 200: ProjectResponseSchema },
      metadata: access({ minRole: "MEMBER" }),
      summary: "Rename a project (owner or ADMIN)",
    },
    deleteProject: {
      method: "DELETE",
      path: "/projects/:id",
      responses: { 200: ProjectResponseSchema },
      metadata: access({ minRole: "MEMBER" }),
      summary: "Delete a project (owner or ADMIN)",
    },
  },
  { commonResponses: commonErrorResponses },
);
