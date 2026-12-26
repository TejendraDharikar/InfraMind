# syntax=docker/dockerfile:1
# Build context: repository root.
#   docker build -f apps/inframind-backend/Dockerfile .

# ---- build: compile the shared contract and the backend ----
FROM node:22-alpine AS build
WORKDIR /app
ENV HUSKY=0 NX_DAEMON=false

COPY package.json yarn.lock nx.json ./
COPY libs/contract/package.json libs/contract/
COPY apps/inframind-backend/package.json apps/inframind-backend/
COPY apps/inframind-frontend/package.json apps/inframind-frontend/
RUN yarn install --frozen-lockfile --network-timeout 600000

COPY libs/contract libs/contract
COPY apps/inframind-backend apps/inframind-backend
# Builds @inframind/contract first (nx dependsOn ^build), then prisma generate + tsc
RUN yarn nx run inframind-backend:build --skip-nx-cache

# ---- deps: production dependencies of the backend and contract only ----
FROM node:22-alpine AS deps
WORKDIR /app
ENV HUSKY=0
COPY yarn.lock ./
COPY libs/contract/package.json libs/contract/
COPY apps/inframind-backend/package.json apps/inframind-backend/
# A root manifest limited to the two workspaces the backend needs, so the
# frontend's dependencies (Next.js, React, ...) stay out of the image.
RUN printf '{"private":true,"workspaces":["libs/contract","apps/inframind-backend"]}' > package.json \
 && yarn install --production --ignore-scripts --network-timeout 600000 \
 && yarn cache clean
COPY apps/inframind-backend/prisma apps/inframind-backend/prisma
RUN yarn --cwd apps/inframind-backend prisma generate

# ---- runtime ----
FROM node:22-alpine AS runtime
WORKDIR /app
# DATABASE_URL (pooled) and DATABASE_URL_UNPOOLED (migrations) come from the
# environment: Neon in production, the db service in docker-compose.
ENV NODE_ENV=production \
    PORT=5000

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/package.json ./package.json
COPY --from=build /app/libs/contract/package.json libs/contract/package.json
COPY --from=build /app/libs/contract/dist libs/contract/dist
COPY --from=build /app/apps/inframind-backend/package.json apps/inframind-backend/package.json
COPY --from=build /app/apps/inframind-backend/dist apps/inframind-backend/dist
COPY --from=build /app/apps/inframind-backend/prisma apps/inframind-backend/prisma
# Served at /agent.mjs and /install.sh (see src/agent-files.ts)
COPY agent agent

USER node
WORKDIR /app/apps/inframind-backend

EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" >/dev/null || exit 1

# Apply pending migrations, then start the server.
CMD ["sh", "-c", "npx prisma migrate deploy && exec node dist/index.js"]
