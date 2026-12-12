import z from "zod";
import { DateTimeSchema, envelope, listEnvelope } from "../common";
import { RoleSchema } from "../enums";

export const UserSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string().nullable(),
  role: RoleSchema,
  createdAt: DateTimeSchema,
});

export type TUserSchema = z.infer<typeof UserSchema>;

export const CreateUserBodySchema = z.object({
  email: z.string().email(),
  name: z.string().nullable().optional(),
  role: RoleSchema.default("MEMBER"),
});

export type TCreateUserBodySchema = z.infer<typeof CreateUserBodySchema>;

export const UpdateUserBodySchema = z.object({
  email: z.string().email().optional(),
  name: z.string().nullable().optional(),
  role: RoleSchema.optional(),
});

export type TUpdateUserBodySchema = z.infer<typeof UpdateUserBodySchema>;

export const UserResponseSchema = envelope(UserSchema);
export const UsersListResponseSchema = listEnvelope(UserSchema);
