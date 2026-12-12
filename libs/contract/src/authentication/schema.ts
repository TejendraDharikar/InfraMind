import z from "zod";
import { envelope } from "../common";
import { UserSchema } from "../users/schema";

export const PasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters");

export const RegisterBodySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: PasswordSchema,
  name: z.string().trim().min(1).max(100).optional(),
});

export type TRegisterBodySchema = z.infer<typeof RegisterBodySchema>;

export const LoginBodySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

export type TLoginBodySchema = z.infer<typeof LoginBodySchema>;

/** The signed-in user. The session itself travels in an httpOnly cookie. */
export const SessionResponseSchema = envelope(UserSchema);

export type TSessionResponseSchema = z.infer<typeof SessionResponseSchema>;
