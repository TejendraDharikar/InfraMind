import { initContract } from "@ts-rest/core";
import { access, commonErrorResponses } from "../common";
import {
  CreateSubscriptionBodySchema,
  SubscriptionResponseSchema,
  SubscriptionsListResponseSchema,
} from "./schema";

const c = initContract();

export const subscriptionsContract = c.router(
  {
    getSubscriptions: {
      method: "GET",
      path: "/subscriptions",
      responses: { 200: SubscriptionsListResponseSchema },
      summary: "List subscriptions",
    },
    createSubscription: {
      method: "POST",
      path: "/subscriptions",
      body: CreateSubscriptionBodySchema,
      responses: { 201: SubscriptionResponseSchema },
      summary: "Start a subscription",
    },
    cancelSubscription: {
      method: "DELETE",
      path: "/subscriptions/:id",
      responses: { 200: SubscriptionResponseSchema },
      summary: "Cancel a subscription (sets status CANCELLED and endsAt now)",
    },
  },
  {
    commonResponses: commonErrorResponses,
    metadata: access({ minRole: "ADMIN" }),
  },
);
