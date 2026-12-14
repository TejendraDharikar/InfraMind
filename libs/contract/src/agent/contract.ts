import { initContract } from "@ts-rest/core";
import { access, commonErrorResponses } from "../common";
import {
  AgentMetricBodySchema,
  CreateMetricResponseSchema,
} from "../inframind/schema";

const c = initContract();

/**
 * Routes called by the metrics agent running on each server. They take the
 * server's agent key (`Authorization: Bearer imk_…`) instead of a session.
 */
export const agentContract = c.router(
  {
    reportMetrics: {
      method: "POST",
      metadata: access({ agent: true }),
      path: "/agent/metrics",
      body: AgentMetricBodySchema,
      responses: { 201: CreateMetricResponseSchema },
      summary:
        "Record a reading for the key's server, mark it as seen, and raise alerts for any anomalies",
    },
  },
  { commonResponses: commonErrorResponses },
);
