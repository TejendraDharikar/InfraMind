import z from "zod";
import { DateTimeSchema, envelope, listEnvelope } from "../common";
import { PlanSchema } from "../enums";

// Subscription.status is a plain string column in Prisma ("ACTIVE", "CANCELLED", ...).
export const SubscriptionSchema = z.object({
  id: z.string(),
  userId: z.string(),
  plan: PlanSchema,
  status: z.string(),
  startedAt: DateTimeSchema,
  endsAt: DateTimeSchema.nullable(),
});

export type TSubscriptionSchema = z.infer<typeof SubscriptionSchema>;

export const CreateSubscriptionBodySchema = z.object({
  userId: z.string(),
  plan: PlanSchema,
  endsAt: z.string().datetime().nullable().optional(),
});

export type TCreateSubscriptionBodySchema = z.infer<
  typeof CreateSubscriptionBodySchema
>;

export const SubscriptionResponseSchema = envelope(SubscriptionSchema);
export const SubscriptionsListResponseSchema = listEnvelope(SubscriptionSchema);
