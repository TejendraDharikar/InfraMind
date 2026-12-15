import { initContract } from "@ts-rest/core";
import { agentContract } from "./agent/contract";
import { authenticationContract } from "./authentication/contract";
import { clientContract } from "./client/contract";
import { dashboardContract } from "./dashboard/contract";
import { inframindContract } from "./inframind/contract";
import { organizationsContract } from "./organizations/contract";
import { projectsContract } from "./projects/contract";
import { subscriptionsContract } from "./subscriptions/contract";
import { usersContract } from "./users/contract";

const c = initContract();

type ContractType = {
  agent: typeof agentContract;
  authentication: typeof authenticationContract;
  client: typeof clientContract;
  dashboard: typeof dashboardContract;
  inframind: typeof inframindContract;
  organizations: typeof organizationsContract;
  users: typeof usersContract;
  projects: typeof projectsContract;
  subscriptions: typeof subscriptionsContract;
};

/** The whole API. Paths are relative to the `/api` prefix. */
export const contract: ContractType = c.router({
  agent: agentContract,
  authentication: authenticationContract,
  client: clientContract,
  dashboard: dashboardContract,
  inframind: inframindContract,
  organizations: organizationsContract,
  users: usersContract,
  projects: projectsContract,
  subscriptions: subscriptionsContract,
});
