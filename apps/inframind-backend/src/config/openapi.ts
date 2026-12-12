import { generateOpenApi } from '@ts-rest/open-api';
import { contract } from '@inframind/contract';

/**
 * Builds the OpenAPI document straight from the ts-rest contract, so the
 * Swagger UI can never drift from what the API actually validates.
 */
export const buildOpenApiDocument = (serverUrl: string) => {
  // Only the sub-contracts the backend serves; auth arrives in Phase 2.
  const { dashboard, inframind, users, projects, subscriptions } = contract;

  const document = generateOpenApi(
    { dashboard, inframind, users, projects, subscriptions },
    {
      info: {
        title: 'Inframind API',
        version: '1.0.0',
        description:
          'AI-Powered DevOps Dashboard — infrastructure monitoring, metrics collection and intelligent alerting. Generated from @inframind/contract.',
      },
      servers: [{ url: `${serverUrl}/api` }],
    },
    {
      setOperationId: true,
      operationMapper: (operation, route) => ({
        ...operation,
        tags: [route.path.split('/')[1] ?? 'api'],
      }),
    },
  );

  return document;
};
