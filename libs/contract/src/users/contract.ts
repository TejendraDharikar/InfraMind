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
      summary: "List the members of the current organisation",
    },
    getUserById: {
      method: "GET",
      path: "/users/:id",
      responses: { 200: UserResponseSchema },
      summary: "Get a member of the current organisation",
    },
    createUser: {
      method: "POST",
      path: "/users",
      body: CreateUserBodySchema,
      responses: { 201: UserResponseSchema },
      summary:
        "Add a member: creates the account, or adds an existing account by email",
    },
    updateUser: {
      method: "PUT",
      path: "/users/:id",
      body: UpdateUserBodySchema,
      responses: { 200: UserResponseSchema },
      summary: "Update your own details, or another member's role",
    },
    deleteUser: {
      method: "DELETE",
      path: "/users/:id",
      responses: { 200: UserResponseSchema },
      summary:
        "Remove a member from the current organisation (the account itself stays)",
    },
  },
  {
    commonResponses: commonErrorResponses,
    metadata: access({ minRole: "ADMIN" }),
  },
);
