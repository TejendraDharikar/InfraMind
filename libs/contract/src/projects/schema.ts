import z from "zod";
import { DateTimeSchema, envelope, listEnvelope } from "../common";
import { UserSummarySchema } from "../users/schema";

export const ProjectSchema = z.object({
  id: z.string(),
  name: z.string(),
  ownerId: z.string(),
  createdAt: DateTimeSchema,
  owner: UserSummarySchema.optional(),
});

export type TProjectSchema = z.infer<typeof ProjectSchema>;

// The owner is always the signed-in user.
export const CreateProjectBodySchema = z.object({
  name: z.string().trim().min(1).max(100),
});

export type TCreateProjectBodySchema = z.infer<typeof CreateProjectBodySchema>;

export const UpdateProjectBodySchema = CreateProjectBodySchema.partial();

export type TUpdateProjectBodySchema = z.infer<typeof UpdateProjectBodySchema>;

export const ProjectResponseSchema = envelope(ProjectSchema);
export const ProjectsListResponseSchema = listEnvelope(ProjectSchema);
