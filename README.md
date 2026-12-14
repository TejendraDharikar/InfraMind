# Inframind

**An AI-assisted DevOps dashboard for monitoring servers, spotting anomalies and handling alerts in real time.**

Inframind collects resource metrics (CPU, memory, network, disk) from your servers. It checks every reading for anomalies, raises alerts when something looks wrong, and pushes everything live to a dashboard. Alerts can also be forwarded to external tools through webhooks.

> **Project status:** in active development. The backend API, the shared contract, authentication and the web dashboard are in place. See [Roadmap](#roadmap).

---

## Contents

- [Features](#features)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [Repository layout](#repository-layout)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Scripts](#scripts)
- [Authentication and roles](#authentication-and-roles)
- [API](#api)
- [Anomaly detection](#anomaly-detection)
- [Real-time events](#real-time-events)
- [Webhooks](#webhooks)
- [Testing](#testing)
- [Development workflow](#development-workflow)
- [Roadmap](#roadmap)

---

## Features

- **Server inventory.** Track each server's name, host and status (`ONLINE`, `DEGRADED`, `OFFLINE`), grouped into projects.
- **Metrics collection.** Record CPU, memory, network and disk usage (0–100%), then query them with pagination or fetch a server's latest readings ready for charting.
- **Anomaly detection.** Every new reading is checked against warning and critical thresholds. Several elevated metrics at once raise a combined "AI insight" alert. A critical reading marks the server `DEGRADED`.
- **Alerts.** Each alert has a severity (`INFO`, `WARNING`, `CRITICAL`) and goes through a lifecycle (`OPEN` → `ACKNOWLEDGED` → `RESOLVED`). Resolution time and the person who handled it are recorded.
- **Dashboard summary.** Server counts by status, an open-alert breakdown, and 24-hour metric averages.
- **Live updates.** New metrics, alerts and server changes are pushed to signed-in browsers over Socket.io.
- **Webhooks.** Alert batches are forwarded to any HTTP endpoint (Slack, Discord, PagerDuty bridges and similar).
- **Accounts and roles.** Cookie-based sessions, four roles, and access rules declared next to each API route. The dashboard shows each person only the pages and actions their role allows.
- **User management.** Admins add people, change their roles and remove them from the Users page.
- **Customisable dashboard.** Widgets can be dragged and resized, and the layout is saved in the browser.
- **Generated API docs.** Swagger UI is built from the same contract the server enforces, so the docs can't drift from the API.

## How it works

```mermaid
flowchart LR
    subgraph Clients
        B[Browser<br/>Next.js dashboard]
        A[Agents / scripts<br/>posting metrics]
    end

    subgraph Backend["Backend (Express)"]
        R[ts-rest router<br/>validation + access rules]
        C[Controllers]
        AD[Anomaly detection]
        WH[Webhook dispatcher]
        WS[Socket.io]
    end

    DB[(Prisma<br/>Postgres)]
    EXT[External services<br/>Slack, etc.]
    K[[libs/contract<br/>routes + zod schemas]]

    B -- "/api (proxied by Next.js)" --> R
    A -- "POST /api/metrics" --> R
    R --> C --> DB
    C --> AD --> C
    C --> WH --> EXT
    C --> WS -- live events --> B
    K -. types + validation .-> R
    K -. typed client .-> B
```

**The contract is the single source of truth.** Every endpoint is declared once in `libs/contract`: its path, method, request and response schemas (zod), and who may call it. From that one definition:

- the backend validates every request and every response against it,
- the access rules are enforced by a single middleware,
- the OpenAPI document and Swagger UI are generated,
- the frontend uses a fully typed API client built from it.

**Request lifecycle**

1. The Next.js app proxies `/api/*` to the backend, so the session cookie stays first-party.
2. `authenticate` reads the session cookie and loads the user. If there is no valid cookie, the request continues as anonymous.
3. ts-rest matches the route and validates params, query and body. A failure returns `400`.
4. `authorize` checks the route's access metadata and returns `401` or `403` if the caller isn't allowed.
5. The controller runs. Prisma errors are mapped to `404`, `409` or `400`, and anything unexpected becomes a `500`.
6. The response is validated against the contract before it is sent. Undeclared fields are stripped, and a response that breaks the contract becomes a `500`.

**What happens when a metric arrives** (`POST /api/metrics`)

1. The server must exist, otherwise the request gets a `404`.
2. The metric is stored and broadcast as `new_metric`.
3. The reading goes through anomaly detection. Each anomaly becomes an `OPEN` alert and is broadcast as `new_alert`.
4. Active webhooks are notified (see [Webhooks](#webhooks)).
5. If any anomaly is `CRITICAL`, the server is set to `DEGRADED` and `server_updated` is broadcast.

## Tech stack

| Area | Technology |
| --- | --- |
| Monorepo | Yarn 1 workspaces, Nx 20 |
| Shared contract | [ts-rest](https://ts-rest.com) 3.52, zod 3.25 |
| Backend | Node.js 22, Express 4, TypeScript 5 |
| Database | Prisma 6 with Postgres (Neon in production) |
| Auth | scrypt password hashing, HS256 JWT in an httpOnly cookie, express-rate-limit |
| Real time | Socket.io 4 |
| API docs | @ts-rest/open-api, swagger-ui-express |
| Frontend | Next.js 15, React 19, Tailwind CSS 3, Chart.js, react-grid-layout |
| Testing | Jest, ts-jest, Supertest, socket.io-client |
| Tooling | ESLint, Prettier, Husky, commitlint (Conventional Commits) |
| Containers | Docker, Docker Compose |

> zod is pinned to v3 on purpose: ts-rest 3.52 (the latest stable release) only types correctly with zod 3.

## Repository layout

```
inframind/
├── apps/
│   ├── inframind-backend/          Express API
│   │   ├── prisma/schema.prisma    Data model
│   │   ├── src/
│   │   │   ├── index.ts            App entry: CORS, Swagger, Socket.io, /api mount
│   │   │   ├── router.ts           Wires the contract to controllers; error mapping
│   │   │   ├── controllers/        One file per domain (servers, metrics, alerts, …)
│   │   │   ├── middleware/auth.ts  authenticate / authorize / currentUser
│   │   │   ├── services/           anomaly detection, webhooks, sessions, passwords
│   │   │   ├── config/             env validation, OpenAPI generation
│   │   │   ├── socket.ts           Socket.io server (socket token or session cookie)
│   │   │   ├── seed.ts             Demo data and first SUPER_ADMIN
│   │   │   └── __tests__/          Jest + Supertest suites
│   │   ├── .env.example
│   │   └── Dockerfile
│   └── inframind-frontend/         Next.js dashboard
│       ├── app/                    Pages: dashboard, servers, metrics, alerts, users, settings, login, register
│       │   ├── components/         Widgets, charts, layout, auth form
│       │   └── lib/                Typed API client, auth and socket providers, status styles
│       ├── middleware.ts           Sends visitors without a session to /login
│       ├── .env.example
│       └── Dockerfile
├── libs/
│   └── contract/                   @inframind/contract: routes, schemas, enums, access rules
│       └── src/
│           ├── authentication/  dashboard/  inframind/  users/  projects/  subscriptions/
│           ├── common.ts           Envelopes, error shape, access metadata
│           └── enums.ts            Mirrors the Prisma enums; role ranking
├── docker-compose.yml
├── nx.json
└── package.json                    Workspaces and root scripts
```

For the full, always-current API reference, run the backend and open the generated Swagger UI at `/api-docs`.

## Getting started

### Prerequisites

- Node.js **22** (`nvm use` reads `.nvmrc`)
- Yarn **1.22**
- OpenSSL (to generate a secret) or any other source of random bytes

### 1. Install

```bash
git clone https://github.com/TejendraDharikar/InfraMind.git
cd InfraMind
yarn install
```

### 2. Configure the backend

```bash
cp apps/inframind-backend/.env.example apps/inframind-backend/.env
echo "JWT_SECRET=$(openssl rand -hex 32)" >> apps/inframind-backend/.env
```

The backend refuses to start without a `JWT_SECRET` of at least 32 characters. See [Configuration](#configuration) for every variable.

### 3. Create the database and seed it

```bash
yarn db:push      # create or update the Postgres schema at DATABASE_URL
yarn db:seed      # demo servers, 24h of metrics, sample alerts, first SUPER_ADMIN
```

The seed creates a `SUPER_ADMIN` account (`admin@inframind.local` by default). If `SEED_ADMIN_PASSWORD` isn't set, a random password is generated and **printed once**. Note it down. Running the seed again keeps existing users but replaces the demo servers, metrics and alerts.

### 4. Run

```bash
yarn dev:backend    # http://localhost:5000   (builds the contract first)
yarn dev:frontend   # http://localhost:3000
```

| URL | What |
| --- | --- |
| http://localhost:3000 | Dashboard (sign in with the seeded admin account) |
| http://localhost:5000/api-docs | Swagger UI |
| http://localhost:5000/api-docs.json | OpenAPI document |
| http://localhost:5000/api/health | Health check |

### 5. Try the API

```bash
# sign in and keep the session cookie
curl -c jar.txt -X POST localhost:5000/api/auth/login \
  -H 'content-type: application/json' \
  -d '{"email":"admin@inframind.local","password":"<seed password>"}'

# use it
curl -b jar.txt localhost:5000/api/dashboard/summary
curl -b jar.txt "localhost:5000/api/servers?status=DEGRADED"
```

### Docker

```bash
docker compose up --build
```

Compose runs a local Postgres 17 (data in the `db_data` volume), so Docker runs never touch the Neon production database. The only variable you must set is `JWT_SECRET`; `FRONTEND_PORT` and `BACKEND_PORT` override the host ports. The backend container applies migrations (`prisma migrate deploy`) on start.

In production everything runs in Singapore: the backend on Render (`render.yaml`, the same Dockerfile), the database on Neon (`aws-ap-southeast-1`) and the frontend on Vercel (functions in `sin1`).

Vercel project settings: Root Directory `apps/inframind-frontend`, with "Include files outside the root directory" on. `apps/inframind-frontend/vercel.json` sets the region and builds `@inframind/contract` before `next build`. Set `BACKEND_URL` and `NEXT_PUBLIC_BACKEND_URL` to the Render URL; both are read at build time, so redeploy after changing them. On Render, `FRONTEND_ORIGIN` must be the Vercel URL.

## Configuration

Backend variables, read from `apps/inframind-backend/.env`:

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | yes | – | Neon Postgres pooled connection string (`-pooler` host), used by the app |
| `DATABASE_URL_UNPOOLED` | yes | – | Neon direct connection string, used by Prisma Migrate |
| `JWT_SECRET` | yes | – | Signs session tokens. Random, 32+ characters |
| `PORT` | no | `5000` | HTTP port |
| `FRONTEND_ORIGIN` | no | `http://localhost:3000` | Origin allowed by CORS and Socket.io |
| `SESSION_TTL_SECONDS` | no | `604800` (7 days) | Session and cookie lifetime |
| `AUTH_RATE_LIMIT` | no | `20` | Login/register attempts per 15 minutes per IP |
| `TRUST_PROXY` | no | `loopback` | Express `trust proxy` setting, so rate limits see real client IPs |
| `SEED_ADMIN_EMAIL` | no | `admin@inframind.local` | First SUPER_ADMIN created by `yarn db:seed` |
| `SEED_ADMIN_PASSWORD` | no | random, printed once | Its password |

In production (`NODE_ENV=production`) the session cookie is also marked `Secure`, so serve the app over HTTPS.

Frontend variables, read from `apps/inframind-frontend/.env.local` (see `.env.example`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `BACKEND_URL` | `http://localhost:5000` | Where the Next.js server proxies `/api/*`. Read at build time |
| `NEXT_PUBLIC_BACKEND_URL` | `http://localhost:5000` | Where the browser reaches the backend directly, for Socket.io and the API docs link |

The browser calls the API through the `/api` proxy, so the session cookie stays on the dashboard's own origin.

## Scripts

Run these from the repository root:

| Command | What it does |
| --- | --- |
| `yarn dev:backend` | Build the contract, then start the API with hot reload (tsx) |
| `yarn dev:frontend` | Start the Next.js dev server |
| `yarn build:contract` | Compile `libs/contract` to `libs/contract/dist` |
| `yarn build:all` | Build every project (contract first) |
| `yarn lint:all` | Lint every project |
| `yarn db:push` | Sync the Prisma schema to the database |
| `yarn db:generate` | Regenerate the Prisma client |
| `yarn db:seed` | Seed demo data and the first SUPER_ADMIN |
| `yarn db:studio` | Open Prisma Studio |
| `yarn nx run inframind-backend:test` | Build the contract, then run the backend tests |

The backend imports the **compiled** contract. If you run `jest` or `tsx` directly instead of through Nx, run `yarn build:contract` after changing anything in `libs/contract`.

## Authentication and roles

**Sessions**

- `POST /api/auth/login` sets an `inframind_session` cookie containing an HS256 JWT. The cookie is `httpOnly` and `SameSite=Lax`, and `Secure` in production.
- The user is reloaded from the database on every request, so a role change or a deleted account takes effect immediately.
- Passwords are hashed with scrypt. The hash is excluded from every Prisma query by default; only the login flow asks for it.
- A wrong password and an unknown email get the same response and take the same time, so the API doesn't reveal which accounts exist.
- Login and register are rate-limited per client IP. Going over the limit returns `429`.
- Socket.io connections must be signed in. In production the frontend (Vercel) and backend (Render) are different sites, so the browser can't send the session cookie to the backend. Instead it calls `POST /api/auth/socket-token` (through the proxied API, where the cookie works) and passes the result as `auth.token`. The token lasts 60 seconds, is fetched again for every reconnect, and is rejected as a session cookie. When both share a site (local dev) the cookie also works.

**Roles**, from least to most privileged:

| Role | Can |
| --- | --- |
| `VIEWER` | Read servers, metrics, alerts, projects and the dashboard |
| `MEMBER` | Everything above, plus create and update servers, metrics and alerts, and manage **their own** projects |
| `ADMIN` | Everything above, plus manage webhooks, subscriptions, any project, and users ranked **below** ADMIN |
| `SUPER_ADMIN` | Everything, including managing admins |

Additional rules:

- Self-registration always creates a `MEMBER`. A `role` field in the request is ignored.
- Nobody can change their own role or delete their own account.
- Webhooks, including reading them, are limited to `ADMIN` because their URLs are often secrets.

**Declaring access.** Each route in the contract carries its rule as metadata:

```ts
createServer: {
  method: "POST",
  path: "/servers",
  body: CreateServerBodySchema,
  responses: { 201: ServerResponseSchema },
  metadata: access({ minRole: "MEMBER" }),   // or access({ public: true })
},
```

A route with no metadata requires a signed-in user of any role. A whole router can set a default, as `users` and `subscriptions` do with `minRole: "ADMIN"`.

## API

All routes are under `/api`. The full reference, with every schema, is in Swagger at `/api-docs`.

**Response shapes**

```jsonc
// success
{ "success": true, "data": { /* … */ } }

// lists
{ "success": true, "data": [ /* … */ ],
  "pagination": { "total": 42, "limit": 100, "offset": 0 },
  "timestamp": "2026-12-01T10:00:00.000Z" }

// every error: 400, 401, 403, 404, 409, 429, 500
{ "success": false, "error": "Validation failed", "details": { /* optional */ } }
```

Dates are ISO-8601 strings. Enum values are uppercase (`ONLINE`, `CRITICAL`, `RESOLVED`, …).

**Endpoints**

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| POST | `/auth/register` | public | Create a MEMBER account and sign in |
| POST | `/auth/login` | public | Sign in (sets the cookie) |
| POST | `/auth/logout` | public | Sign out (clears the cookie) |
| GET | `/auth/me` | signed in | The current user |
| GET | `/dashboard/summary` | signed in | Counts, alert breakdown, 24h averages |
| GET | `/servers` | signed in | List; filter `status`, paginate with `limit`/`offset` |
| GET | `/servers/:id` | signed in | One server with its 10 latest metrics and 5 latest alerts |
| POST | `/servers` | MEMBER | Create (creator recorded) |
| PUT | `/servers/:id` | MEMBER | Update |
| DELETE | `/servers/:id` | MEMBER | Delete, together with its metrics and alerts |
| GET | `/metrics` | signed in | List; filter `serverId`, paginate |
| GET | `/metrics/:id` | signed in | One metric |
| GET | `/metrics/server/:serverId/latest` | signed in | Latest `limit` readings (default 24), oldest first |
| POST | `/metrics` | MEMBER | Record a reading and run anomaly detection |
| GET | `/alerts` | signed in | List; filter `serverId`, `severity`, `status`, paginate |
| GET | `/alerts/:id` | signed in | One alert |
| POST | `/alerts` | MEMBER | Create |
| PUT | `/alerts/:id` | MEMBER | Update. `RESOLVED` stamps `resolvedAt`; reopening clears it |
| DELETE | `/alerts/:id` | MEMBER | Delete |
| GET | `/webhooks` | ADMIN | List |
| POST | `/webhooks` | ADMIN | Create |
| PUT | `/webhooks/:id` | ADMIN | Update |
| PUT | `/webhooks/:id/toggle` | ADMIN | Turn on or off |
| DELETE | `/webhooks/:id` | ADMIN | Delete |
| GET | `/projects` | signed in | List, with owners |
| GET | `/projects/:id` | signed in | One project |
| POST | `/projects` | MEMBER | Create, owned by the caller |
| PUT | `/projects/:id` | owner or ADMIN | Rename |
| DELETE | `/projects/:id` | owner or ADMIN | Delete |
| GET | `/users` | ADMIN | List |
| GET | `/users/:id` | ADMIN | One user |
| POST | `/users` | ADMIN | Create, with an initial password |
| PUT | `/users/:id` | ADMIN | Update (see the role rules above) |
| DELETE | `/users/:id` | ADMIN | Delete |
| GET | `/subscriptions` | ADMIN | List |
| POST | `/subscriptions` | ADMIN | Start a plan (`FREE`, `PRO`, `ENTERPRISE`) |
| DELETE | `/subscriptions/:id` | ADMIN | Cancel |
| GET | `/health` | public | Liveness check (outside the contract) |

**Adding an endpoint**

1. Declare it in the right `libs/contract/src/<domain>/contract.ts`, with zod schemas in the matching `schema.ts`, and set its access metadata.
2. Implement it in `apps/inframind-backend/src/controllers/<domain>.ts`, typed as `AppRouteImplementation<C['routeName']>`. TypeScript then checks the request and response types against the contract.
3. Register it in `src/router.ts`. ts-rest fails the type check if any contract route is left unimplemented.
4. Add tests. Swagger picks the new route up automatically.

## Anomaly detection

Every recorded metric is checked against fixed thresholds (`src/services/anomaly.ts`):

| Metric | WARNING at | CRITICAL at |
| --- | --- | --- |
| CPU | 70% | 85% |
| Memory | 75% | 90% |
| Network | 80% | 95% |
| Disk | 80% | 92% |

- Each metric over a threshold creates one alert of that severity, typed `cpu`, `memory`, `network` or `disk`.
- If **three or more** metrics are at warning level or above at the same time, an extra `CRITICAL` alert of type `anomaly` reports likely resource contention.
- Any `CRITICAL` anomaly marks the server `DEGRADED`.
- `getRecommendation(type, severity)` returns suggested remediation text for each case.

This is rule-based for now. A learned model (for example, an Isolation Forest over each server's history) is planned to replace the fixed thresholds.

## Real-time events

The backend broadcasts these Socket.io events to every connected, signed-in client:

| Event | Payload | When |
| --- | --- | --- |
| `new_metric` | Metric | A reading is recorded |
| `new_alert` | Alert | An alert is created, either directly or by anomaly detection |
| `alert_updated` | Alert (with server) | An alert changes |
| `alert_deleted` | alert id | An alert is deleted |
| `server_updated` | Server | A server is updated or degraded |
| `server_deleted` | server id | A server is deleted |

Browsers must connect with `withCredentials: true` so the session cookie is sent. Connections without a valid session are refused with `Authentication required`.

## Webhooks

When a reading raises alerts, each **active** webhook gets a `POST` with this body:

```json
{ "server": "web-prod-01", "alerts": [ { "type": "cpu", "severity": "CRITICAL", "message": "…" } ] }
```

- A webhook whose `events` list (comma-separated) contains `all` receives every batch.
- Other webhooks receive only batches that contain a `CRITICAL` alert.
- Delivery is fire-and-forget: failures are logged and never slow down or fail the metric request.

## Testing

```bash
yarn nx run inframind-backend:test
```

Five suites (72 tests) run against an in-memory Prisma mock:

- `admin.test.ts`: users, projects, subscriptions and the role rules.
- `infrastructure.test.ts`: servers, metrics, alerts, webhooks, dashboard, access control and error mapping.
- `auth.test.ts`: register, login, `/me`, logout and cookie flags.
- `rate-limit.test.ts`: login throttling.
- `socket.test.ts`: signed-in Socket.io connections (session cookie or socket token), using a real server.

Because responses are validated against the contract, a test also fails if a handler returns something the contract doesn't allow.

## Development workflow

- **Branches:** work on a feature branch and open a pull request into `main`.
- **Commits:** follow [Conventional Commits](https://www.conventionalcommits.org), e.g. `feat(auth): add password reset`. commitlint enforces this, and `.gitmessage` is a template.
- **Pre-commit:** Husky runs `nx run-many -t lint` across all projects. A lint error blocks the commit.
- **Secrets:** `.env` files and `*.db` files are git-ignored. Only `.env.example` is committed.

## Roadmap

- [x] **Phase 1: one shared contract.** `@inframind/contract`, enums aligned with Prisma, typed controllers, request and response validation, generated OpenAPI.
- [x] **Phase 2: authentication.** Cookie sessions, roles, contract-declared access rules, rate limiting, protected sockets (cookie or short-lived socket token).
- [x] **Phase 3: frontend.** Typed ts-rest client, login and registration pages, role-aware pages and actions, user management, the session-aware socket.
- [ ] **Phase 4: intelligence and alerting.**
  - [x] Metrics agent (`agent/inframind-agent.mjs`), per-server agent keys and server heartbeat.
  - [ ] Learned anomaly detection, richer webhook events, billing on top of subscriptions.
- [ ] **Phase 5: production.**
  - [x] Postgres on Neon, with Prisma migrations.
  - [x] Deployment: backend on Render (Docker), frontend on Vercel.
  - [x] CI on GitHub Actions: build (with type checks), lint and backend tests on every push to `main` and `develop` and on every pull request.
  - [ ] Hardened Docker images.

Open design questions:

- Should Inframind stay **single-organisation** or become **multi-tenant**? Multi-tenant would mean adding organisations and memberships.
- Should registration include **email/OTP verification**? A draft exists in `libs/contract/src/client`.
