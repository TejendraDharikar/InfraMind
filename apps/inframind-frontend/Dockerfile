# syntax=docker/dockerfile:1
# Build context: repository root. Used by docker-compose for local runs;
# production frontend is deployed on Vercel.

# ---- build ----
FROM node:22-alpine AS build
WORKDIR /app
ENV HUSKY=0 NX_DAEMON=false NEXT_TELEMETRY_DISABLED=1 NEXT_STANDALONE=1

COPY package.json yarn.lock nx.json ./
COPY libs/contract/package.json libs/contract/
COPY apps/inframind-backend/package.json apps/inframind-backend/
COPY apps/inframind-frontend/package.json apps/inframind-frontend/
RUN yarn install --frozen-lockfile --network-timeout 600000

COPY libs/contract libs/contract
COPY apps/inframind-frontend apps/inframind-frontend

# Read by next.config.js (rewrites) and inlined into the client bundle at
# build time, so they are build args, not runtime env.
ARG BACKEND_URL=http://backend:5000
ARG NEXT_PUBLIC_BACKEND_URL=http://localhost:5000
ENV BACKEND_URL=$BACKEND_URL NEXT_PUBLIC_BACKEND_URL=$NEXT_PUBLIC_BACKEND_URL

RUN yarn nx run inframind-frontend:build --skip-nx-cache

# ---- runtime: the traced server and its files, without build tools ----
FROM node:22-alpine AS runtime
# As in the backend image: security fixes in, package managers out.
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules /opt/yarn-* \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
      /usr/local/bin/yarn /usr/local/bin/yarnpkg
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0

COPY --from=build /app/apps/inframind-frontend/.next/standalone ./
COPY --from=build /app/apps/inframind-frontend/.next/static apps/inframind-frontend/.next/static
COPY --from=build /app/apps/inframind-frontend/public apps/inframind-frontend/public
# The only folder the server writes to: resized pictures.
RUN mkdir -p apps/inframind-frontend/.next/cache \
 && chown node:node apps/inframind-frontend/.next/cache

USER node
WORKDIR /app/apps/inframind-frontend

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/login" >/dev/null || exit 1

CMD ["node", "server.js"]
