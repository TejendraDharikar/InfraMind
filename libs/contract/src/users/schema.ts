import z from "zod";
import { DateTimeSchema, envelope, listEnvelope } from "../common";
import { RoleSchema } from "../enums";

/** An account, without anything organisation-specific. */
export const UserSummarySchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string().nullable(),
  createdAt: DateTimeSchema,
});

export type TUserSummarySchema = z.infer<typeof UserSummarySchema>;

/** A member of the current organisation, with their role in it. */
export const UserSchema = UserSummarySchema.extend({
  role: RoleSchema,
});

export type TUserSchema = z.infer<typeof UserSchema>;

/**
 * Adds a member to the current organisation. A new email creates the account
 * with `password`; an email that already has an account adds that account
 * as it is (its password is never changed, so `password` is ignored).
 */
export const CreateUserBodySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(128).optional(),
  name: z.string().nullable().optional(),
  role: RoleSchema.default("MEMBER"),
});

export type TCreateUserBodySchema = z.infer<typeof CreateUserBodySchema>;

/**
 * Members may change their own name and email. Another member's account
 * details are theirs (it may belong to other organisations too): admins only
 * change that member's role here.
 */
export const UpdateUserBodySchema = z.object({
  email: z.string().trim().toLowerCase().email().optional(),
  name: z.string().nullable().optional(),
  role: RoleSchema.optional(),
});

export type TUpdateUserBodySchema = z.infer<typeof UpdateUserBodySchema>;

export const UserResponseSchema = envelope(UserSchema);
export const UsersListResponseSchema = listEnvelope(UserSchema);

/** Works once, until `expiresAt`. Making another replaces it. */
export const PasswordResetLinkSchema = z.object({
  url: z.string(),
  expiresAt: DateTimeSchema,
});

export type TPasswordResetLinkSchema = z.infer<typeof PasswordResetLinkSchema>;

export const PasswordResetLinkResponseSchema = envelope(
  PasswordResetLinkSchema,
);
