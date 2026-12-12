import { initContract } from "@ts-rest/core";
import { access, commonErrorResponses } from "../common";
import {
  CreateUserBodySchema,
  UpdateUserBodySchema,
  UserResponseSchema,
  UsersListResponseSchema,
} from "./schema";

const c = initContract();

export const usersContract = c.router(
  {
    getUsers: {
      method: "GET",
      path: "/users",
      responses: { 200: UsersListResponseSchema },
      summary: "List users",
    },
    getUserById: {
      method: "GET",
      path: "/users/:id",
      responses: { 200: UserResponseSchema },
      summary: "Get a user",
    },
    createUser: {
      method: "POST",
      path: "/users",
      body: CreateUserBodySchema,
      responses: { 201: UserResponseSchema },
      summary: "Create a user",
    },
    updateUser: {
      method: "PUT",
      path: "/users/:id",
      body: UpdateUserBodySchema,
      responses: { 200: UserResponseSchema },
      summary: "Update a user",
    },
    deleteUser: {
      method: "DELETE",
      path: "/users/:id",
      responses: { 200: UserResponseSchema },
      summary: "Delete a user",
    },
  },
  {
    commonResponses: commonErrorResponses,
    metadata: access({ minRole: "ADMIN" }),
  },
);
