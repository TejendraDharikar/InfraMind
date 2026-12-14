import z from "zod";
import { DateTimeSchema, envelope } from "../common";

export const OrganizationSchema = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: DateTimeSchema,
});

export type TOrganizationSchema = z.infer<typeof OrganizationSchema>;

export const OrganizationNameSchema = z.string().trim().min(1).max(100);

export const CreateOrganizationBodySchema = z.object({
  name: OrganizationNameSchema,
});

export type TCreateOrganizationBodySchema = z.infer<
  typeof CreateOrganizationBodySchema
>;

export const UpdateOrganizationBodySchema = z.object({
  name: OrganizationNameSchema,
});

export type TUpdateOrganizationBodySchema = z.infer<
  typeof UpdateOrganizationBodySchema
>;

export const OrganizationResponseSchema = envelope(OrganizationSchema);
