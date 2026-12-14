# syntax=docker/dockerfile:1
# Build context: repository root. Used by docker-compose for local runs;
# production frontend is deployed on Vercel.
FROM node:22-alpine
WORKDIR /app
ENV HUSKY=0 NX_DAEMON=false NEXT_TELEMETRY_DISABLED=1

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

ENV NODE_ENV=production
EXPOSE 3000
CMD ["yarn", "workspace", "inframind-frontend", "start"]
