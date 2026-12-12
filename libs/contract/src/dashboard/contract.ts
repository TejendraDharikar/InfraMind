import { initContract } from "@ts-rest/core";
import { commonErrorResponses } from "../common";
import { DashboardSummaryResponseSchema } from "./schema";

const c = initContract();

export const dashboardContract = c.router(
  {
    getDashboardSummary: {
      method: "GET",
      path: "/dashboard/summary",
      responses: { 200: DashboardSummaryResponseSchema },
      summary:
        "Server counts, open alert breakdown, status distribution and 24h metric averages",
    },
  },
  { commonResponses: commonErrorResponses },
);
