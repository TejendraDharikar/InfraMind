import { generateOpenApi } from "@ts-rest/open-api";
import { contract, type RouteAccess } from "@inframind/contract";
import { SESSION_COOKIE } from "../services/auth";

/**
 * Builds the OpenAPI document straight from the ts-rest contract, so the
 * Swagger UI can never drift from what the API actually validates.
 */
export const buildOpenApiDocument = (serverUrl: string) => {
  // Every sub-contract the backend serves (`client` is still a draft).
  const {
    agent,
    authentication,
    dashboard,
    inframind,
    users,
    projects,
    subscriptions,
  } = contract;

  const document = generateOpenApi(
    {
      agent,
      authentication,
      dashboard,
      inframind,
      users,
      projects,
      subscriptions,
    },
    {
      info: {
        title: "Inframind API",
        version: "1.0.0",
        description:
          "AI-Powered DevOps Dashboard — infrastructure monitoring, metrics collection and intelligent alerting. Generated from @inframind/contract.",
      },
      servers: [{ url: `${serverUrl}/api` }],
    },
    {
      setOperationId: true,
      operationMapper: (operation, route) => {
        const rule = (route.metadata ?? {}) as RouteAccess;
        const who = rule.public
          ? "Public."
          : rule.agent
            ? "Requires a server's agent key: `Authorization: Bearer imk_…`."
            : `Requires a session${rule.minRole ? ` with role ${rule.minRole} or higher` : ""}.`;
        return {
          ...operation,
          tags: [route.path.split("/")[1] ?? "api"],
          description: [who, operation.description].filter(Boolean).join(" "),
          security: rule.public
            ? []
            : rule.agent
              ? [{ agentKey: [] }]
              : [{ sessionCookie: [] }],
        };
      },
    },
  );

  document.components = {
    ...document.components,
    securitySchemes: {
      sessionCookie: { type: "apiKey", in: "cookie", name: SESSION_COOKIE },
      agentKey: { type: "http", scheme: "bearer" },
    },
  };
  return document;
};
