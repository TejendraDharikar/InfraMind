import z from "zod";
import { DateTimeSchema, envelope, listEnvelope } from "../common";
import { PlanSchema } from "../enums";

// Subscription.status is a plain string column in Prisma ("ACTIVE", "CANCELLED", ...).
// Subscriptions are billed to an organisation.
export const SubscriptionSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  plan: PlanSchema,
  status: z.string(),
  startedAt: DateTimeSchema,
  endsAt: DateTimeSchema.nullable(),
});

export type TSubscriptionSchema = z.infer<typeof SubscriptionSchema>;

/** Starts a subscription for the current organisation. */
export const CreateSubscriptionBodySchema = z.object({
  plan: PlanSchema,
  endsAt: z.string().datetime().nullable().optional(),
});

export type TCreateSubscriptionBodySchema = z.infer<
  typeof CreateSubscriptionBodySchema
>;

export const SubscriptionResponseSchema = envelope(SubscriptionSchema);
export const SubscriptionsListResponseSchema = listEnvelope(SubscriptionSchema);
