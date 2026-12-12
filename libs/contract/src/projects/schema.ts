import z from "zod";
import { DateTimeSchema, envelope, listEnvelope } from "../common";
import { UserSchema } from "../users/schema";

export const ProjectSchema = z.object({
  id: z.string(),
  name: z.string(),
  ownerId: z.string(),
  createdAt: DateTimeSchema,
  owner: UserSchema.optional(),
});

export type TProjectSchema = z.infer<typeof ProjectSchema>;

// ownerId moves to the authenticated user once auth lands (Phase 2).
export const CreateProjectBodySchema = z.object({
  name: z.string().min(1),
  ownerId: z.string(),
});

export type TCreateProjectBodySchema = z.infer<typeof CreateProjectBodySchema>;

export const UpdateProjectBodySchema = CreateProjectBodySchema.partial();

export type TUpdateProjectBodySchema = z.infer<typeof UpdateProjectBodySchema>;

export const ProjectResponseSchema = envelope(ProjectSchema);
export const ProjectsListResponseSchema = listEnvelope(ProjectSchema);
