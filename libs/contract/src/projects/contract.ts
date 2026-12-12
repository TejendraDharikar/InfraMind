import { initContract } from "@ts-rest/core";
import { commonErrorResponses } from "../common";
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
      summary: "Create a project",
    },
    updateProject: {
      method: "PUT",
      path: "/projects/:id",
      body: UpdateProjectBodySchema,
      responses: { 200: ProjectResponseSchema },
      summary: "Update a project",
    },
    deleteProject: {
      method: "DELETE",
      path: "/projects/:id",
      responses: { 200: ProjectResponseSchema },
      summary: "Delete a project",
    },
  },
  { commonResponses: commonErrorResponses },
);
