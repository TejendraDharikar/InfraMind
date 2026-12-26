import type { AppRouteImplementation } from "@ts-rest/express";
import type { agentContract } from "@inframind/contract";
import { currentAgentServer } from "../middleware/auth";
import { markSeen } from "../services/heartbeat";
import { recordAgentMetric } from "../services/metrics";
import { created } from "./helpers";

type C = typeof agentContract;

export const reportMetrics: AppRouteImplementation<
  C["reportMetrics"]
> = async ({ req, body }) => {
  const server = currentAgentServer(req);
  await markSeen(server);
  return created(await recordAgentMetric(server, body));
};
