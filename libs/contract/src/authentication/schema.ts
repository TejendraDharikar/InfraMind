import z from "zod";
import { envelope } from "../common";
import { RoleSchema } from "../enums";
import { UserSummarySchema } from "../users/schema";
import { OrganizationSchema } from "../organizations/schema";

export const PasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters");

export const RegisterBodySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: PasswordSchema,
  name: z.string().trim().min(1).max(100).optional(),
  /** The new account's own organisation, which it owns. Defaults to "<name>'s organisation". */
  organizationName: z.string().trim().min(1).max(100).optional(),
});

export type TRegisterBodySchema = z.infer<typeof RegisterBodySchema>;

export const LoginBodySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

export type TLoginBodySchema = z.infer<typeof LoginBodySchema>;

export const ChangePasswordBodySchema = z
  .object({
    currentPassword: z.string().min(1),
    newPassword: PasswordSchema,
  })
  .refine((body) => body.newPassword !== body.currentPassword, {
    message: "The new password must be different from the current one",
    path: ["newPassword"],
  });

export type TChangePasswordBodySchema = z.infer<
  typeof ChangePasswordBodySchema
>;

export const DeleteAccountBodySchema = z.object({
  password: z.string().min(1).max(128),
});

export type TDeleteAccountBodySchema = z.infer<typeof DeleteAccountBodySchema>;

export const ResetPasswordBodySchema = z.object({
  /** From the reset link, after the #. */
  token: z.string().min(1).max(200),
  newPassword: PasswordSchema,
});

export type TResetPasswordBodySchema = z.infer<typeof ResetPasswordBodySchema>;

/** An organisation the user belongs to, with their role in it. */
export const SessionOrganizationSchema = OrganizationSchema.extend({
  role: RoleSchema,
});

export type TSessionOrganizationSchema = z.infer<
  typeof SessionOrganizationSchema
>;

/**
 * The signed-in user. The session itself travels in an httpOnly cookie, which
 * also records the current organisation. `organization` and `role` are null
 * when the user belongs to no organisation (they can then create one).
 */
export const SessionSchema = UserSummarySchema.extend({
  role: RoleSchema.nullable(),
  organization: OrganizationSchema.nullable(),
  organizations: z.array(SessionOrganizationSchema),
});

export type TSessionSchema = z.infer<typeof SessionSchema>;

export const SessionResponseSchema = envelope(SessionSchema);

export type TSessionResponseSchema = z.infer<typeof SessionResponseSchema>;

/**
 * A short-lived token for the Socket.io handshake. The session cookie belongs
 * to the frontend's origin (the API is proxied), so a browser connecting to
 * the backend's own origin can't send it; it sends this token instead.
 */
export const SocketTokenSchema = z.object({
  token: z.string(),
  /** Seconds until the token stops being accepted for a new connection. */
  expiresIn: z.number().int().positive(),
});

export type TSocketTokenSchema = z.infer<typeof SocketTokenSchema>;

export const SocketTokenResponseSchema = envelope(SocketTokenSchema);
