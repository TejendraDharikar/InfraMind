# Inframind

<p align="center">
  <a href="docs/3d/inframind.stl"><img src="docs/3d/system.svg" width="100%" alt="Your servers send readings to the backend. It checks them, stores them in the database, updates the live dashboard, and sends a message to Slack or Discord when something is wrong."></a>
</p>

<p align="center">
  <a href="https://inframind.tejendradharikar.com.np"><b>Open the site</b></a> ·
  <a href="docs/3d/inframind.stl"><b>Turn the 3D model</b></a> ·
  <a href="#getting-started"><b>Run it yourself</b></a> ·
  <a href="#contents"><b>Reference</b></a>
</p>

**Inframind watches your Linux servers and messages your team on Slack or Discord when one runs hot, fills up or stops responding.** It is made for small teams that have servers but nobody whose job is to watch them.

> **Project status:** live, and being tried out with a first group of teams. See [Roadmap](#roadmap).

## The short version

### What happens every minute

The numbers match the picture above.

1. **Your servers.** A small script, the *agent*, sends four numbers from each server: CPU, memory, disk and network use, in percent. It reads no files or logs and opens no ports.
2. **Backend.** Checks each reading against the server's limits and against what is normal for that server.
3. **Database.** Keeps 30 days of readings, so you can see what led up to a problem.
4. **Live dashboard.** Shows new readings and alerts as they arrive, without reloading the page.
5. **Slack or Discord.** Gets a message when something is wrong, and another when it is over.

### When it messages you

<p align="center">
  <img src="docs/3d/alert.svg" width="100%" alt="Example of CPU use over 20 minutes. A spike of one reading is ignored. After one minute above the 85% limit there is one alert and one message. After five normal minutes the alert closes by itself.">
</p>

Messages are only useful if they are rare, so Inframind waits until a problem is real:

| What happens | What Inframind does |
| --- | --- |
| A short spike | Nothing |
| Usage stays over a limit for 1 minute | One alert, and one message |
| The server sends nothing for about 3 minutes | A critical alert: it may be down |
| Three or more metrics are high together | One extra critical alert |
| Usage is far above normal for that server for 10 minutes | A warning, even below the limits. Needs 3 days of readings first |
| Everything is normal again for 5 minutes | The alert closes itself, and a message says so |

You can change the limits for each server, and choose which of these each Slack or Discord channel is told about. Details: [Anomaly detection](#anomaly-detection) and [Webhooks](#webhooks).

### Who can do what

<p align="center">
  <img src="docs/3d/roles.svg" width="100%" alt="Four roles, each with more rights than the one before: viewer, member, admin and super admin.">
</p>

Every team has its own **organisation**, and nobody outside it can see its servers. One person can belong to several, with a different role in each. Details: [Organisations](#organisations) and [Authentication and roles](#authentication-and-roles).

### What it is built from

<p align="center">
  <img src="docs/3d/layers.svg" width="100%" alt="Four layers: the dashboard (Next.js and React, on Vercel), the contract (one definition of every API route), the backend (Express, Socket.io and Prisma, on Render) and the database (Postgres, on Neon).">
</p>

The **contract** is what holds it together: each API route is written down once, and both the dashboard and the backend are checked against it. If one side changes and the other doesn't, the build fails. Details: [How it works](#how-it-works).

### Start using it

1. [Register](https://inframind.tejendradharikar.com.np/register). This creates your organisation.
2. On **Servers**, add a server and choose **Connect agent**.
3. Run the command it shows on that server. Readings arrive within seconds.
4. Under **Settings**, add a Slack or Discord webhook and choose **Send test**.

### Words used here

| Word | Meaning |
| --- | --- |
| Agent | The script on your server that sends the readings |
| Reading, or metric | CPU, memory, disk and network use at one moment |
| Limit | The percentage at which a reading counts as a warning or as critical |
| Alert | A problem Inframind has noticed: open, acknowledged or resolved |
| Webhook | The address of a Slack or Discord channel, or of your own program, that gets the messages |
| Organisation | A team's private space: its servers, alerts, members and webhooks |
| Contract | The shared definition of the API in `libs/contract` |

---

The rest of this page is the reference for people who work on the code.

## Contents

- [Features](#features)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [Repository layout](#repository-layout)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Scripts](#scripts)
- [Organisations](#organisations)
- [Authentication and roles](#authentication-and-roles)
- [API](#api)
- [Anomaly detection](#anomaly-detection)
- [Real-time events](#real-time-events)
- [Connecting a server](#connecting-a-server)
- [Webhooks](#webhooks)
- [Testing](#testing)
- [Development workflow](#development-workflow)
- [Roadmap](#roadmap)

---

## Features

- **Server inventory.** Track each server's name, host and status (`ONLINE`, `DEGRADED`, `OFFLINE`), grouped into projects: the Servers page can edit a server, filter by project, and create, rename and delete projects.
- **Metrics collection.** Record CPU, memory, network and disk usage (0–100%), then query them with pagination or fetch a server's latest readings ready for charting. The Metrics page shows them live, or as averages and peaks over the last hour, 24 hours, 7 days or 30 days. Readings older than 30 days are deleted (`METRIC_RETENTION_DAYS`), except each server's newest one; alerts are kept. A server reporting every 60 seconds, the default, takes about 10 MB for 30 days.
- **Anomaly detection.** Every new reading is checked against warning and critical thresholds. Several elevated metrics at once raise a combined "AI insight" alert. An agent's alerts need a full minute over the threshold, and resolve by themselves once the metric is back to normal.
- **Alerts.** Each alert has a severity (`INFO`, `WARNING`, `CRITICAL`) and goes through a lifecycle (`OPEN` → `ACKNOWLEDGED` → `RESOLVED`). Resolution time and the person who handled it are recorded.
- **Dashboard summary.** Server counts by status, an open-alert breakdown, and 24-hour metric averages.
- **Live updates.** New metrics, alerts and server changes are pushed to signed-in browsers over Socket.io.
- **Learned alerts.** After three days of readings, a server that uses far more than it normally does raises a warning, even below its limits.
- **Webhooks.** Each one chooses what it is told about: critical, warning and unusual usage, offline servers, and recoveries. Messages go to Slack and Discord as readable messages, and to any other HTTP endpoint as JSON. A test message shows whether one works.
- **One-command agent.** The Servers page gives a command that installs the agent on a Linux server and keeps it running.
- **Organisations.** Each team's servers, alerts, projects, webhooks and plan are kept apart. One account can belong to several organisations, with a different role in each, and switch between them from the top bar.
- **Accounts and roles.** Cookie-based sessions, four roles per organisation, and access rules declared next to each API route. The dashboard shows each person only the pages and actions their role allows.
- **Works on phones and tablets.** Every page fits from 360 px up, and the dashboard can be installed like an app.
- **Public home page.** Visitors who aren't signed in see what Inframind does, with the metadata search engines and link previews need.
- **Member management.** Admins add people to their organisation (new accounts or existing ones by email), change their roles and remove them from the Users page.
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
    A -- "POST /api/agent/metrics" --> R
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
│       ├── app/                    (app)/: the pages that know who is signed in; welcome/: the public home page
│       │   ├── components/         Widgets, charts, layout, auth form
│       │   └── lib/                Typed API client, auth and socket providers, status styles
│       ├── middleware.ts           Shows visitors without a session the home page (app/welcome) at /, and sends them to /login from other pages
│       ├── .env.example
│       └── Dockerfile
├── libs/
│   └── contract/                   @inframind/contract: routes, schemas, enums, access rules
│       └── src/
│           ├── authentication/  dashboard/  inframind/  users/  projects/  subscriptions/
│           ├── common.ts           Envelopes, error shape, access metadata
│           └── enums.ts            Mirrors the Prisma enums; role ranking
├── agent/                          The agent and its installer, served by the backend
├── docs/3d/                        The pictures and 3D model above; build.mjs draws them
├── scripts/                        Backup backend, moving the database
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

The seed creates an account (`admin@inframind.local` by default) that owns an organisation named "Inframind", as `SUPER_ADMIN`, and puts the demo servers in it. If `SEED_ADMIN_PASSWORD` isn't set, a random password is generated and **printed once**. Note it down. Running the seed again keeps existing users but replaces the demo servers, metrics and alerts in that organisation only.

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

Both images hold only what the app needs to run, without npm or yarn. In Compose the backend and frontend run as an ordinary user, on a read-only file system, with no Linux capabilities, and are reachable from this computer only. On a stop, the backend closes live connections first and waits at most 5 seconds for them; browsers reconnect by themselves. CI builds both images, starts them this way and checks them before anything is deployed.

In production everything runs in Singapore: the backend on Render (`render.yaml`, the same Dockerfile), the database on Neon (`aws-ap-southeast-1`) and the frontend on Vercel (functions in `sin1`).

Vercel project settings: Root Directory `apps/inframind-frontend`, with "Include files outside the root directory" on. `apps/inframind-frontend/vercel.json` sets the region and builds `@inframind/contract` before `next build`. Set `BACKEND_URL` and `NEXT_PUBLIC_BACKEND_URL` to the Render URL; both are read at build time, so redeploy after changing them. On Render, `FRONTEND_ORIGIN` must be the Vercel URL.

#### Backup backend

If Render is down, the backend can run on your own computer behind a free [Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/), at `https://inframind-api.tejendradharikar.com.np`. It uses the same Docker image and the same Neon database, and opens no port on the computer or router. You need Docker, the domain's DNS on Cloudflare, and a root `.env` for the production database (`neon env pull`).

1. `scripts/backup-backend.sh setup`: open the link it prints, sign in to Cloudflare and pick `tejendradharikar.com.np`. Needed once.
2. `scripts/backup-backend.sh start`: starts the backend and the tunnel. They come back by themselves after a reboot.
3. On Vercel, set `BACKEND_URL` and `NEXT_PUBLIC_BACKEND_URL` to `https://inframind-api.tejendradharikar.com.np` and redeploy.
4. `scripts/backup-backend.sh status`: checks the tunnel and the website.

`logs`, `update` (rebuild from the code checked out now) and `stop` do the rest. Pushing to `main` doesn't update the backup.

- The site is down while the computer sleeps, is off or has no internet, so turn off automatic suspend.
- Secrets are kept in `~/.config/inframind-backup`, outside the repository. It has its own `JWT_SECRET`, so everyone signs in again after a switch.
- Agents keep the address they were installed with. To move back to Render without reinstalling them, add `inframind-api.tejendradharikar.com.np` to the Render service as a custom domain and point its DNS record there, instead of changing the address on Vercel.

#### Moving the database

Neon's free plan includes 100 compute-hours a month, and hours are saved only while the database sleeps. Connected agents send a reading every minute, so it stays awake, which uses them up in about 17 days; Neon then stops the database until the next month. Supabase's free plan has no such limit and allows 500 MB, about what 30 servers fill in 30 days.

`scripts/move-database.sh` copies everything to a new, empty Supabase project. It only reads the old database. You need Docker and a root `.env` for the production database. Do this while nobody uses the site, because changes made after the copy stay behind.

1. Create a Supabase project in Singapore. Nothing uses its Data API, so turn that off.
2. `scripts/move-database.sh connect`: paste the address from **Connect → Session pooler** and type the password. The direct address needs IPv6, which Render doesn't have.
3. `scripts/move-database.sh copy`: copies the data, closes the tables to Supabase's own web API, and compares every table.
4. On Render, set both `DATABASE_URL` and `DATABASE_URL_UNPOOLED` to the address that `scripts/move-database.sh show` prints, and deploy.
5. Put the same address in both `.env` files, and in `~/.config/inframind-backup/backend.env` if the backup backend is set up.

To go back, set the old addresses on Render again. Keep the Neon project until the new one has worked for a while.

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
| `AUTH_RATE_LIMIT` | no | `20` | Login, register, password-change and password-reset attempts per 15 minutes per IP |
| `AGENT_OFFLINE_AFTER_SECONDS` | no | `180` | A server whose agent is silent this long is marked `OFFLINE`. Keep it well above the agents' `INFRAMIND_INTERVAL` |
| `METRIC_RETENTION_DAYS` | no | `30` | Older readings are **deleted for good**, once a day. `0` keeps them forever |
| `TRUST_PROXY` | no | `loopback` | Express `trust proxy` setting, so rate limits see real client IPs |
| `SEED_ADMIN_EMAIL` | no | `admin@inframind.local` | First SUPER_ADMIN created by `yarn db:seed` |
| `SEED_ADMIN_PASSWORD` | no | random, printed once | Its password |

In production (`NODE_ENV=production`) the session cookie is also marked `Secure`, so serve the app over HTTPS.

Frontend variables, read from `apps/inframind-frontend/.env.local` (see `.env.example`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `BACKEND_URL` | `http://localhost:5000` | Where the Next.js server proxies `/api/*`. Read at build time |
| `NEXT_PUBLIC_SITE_URL` | `https://inframind.tejendradharikar.com.np` | The site's own address, for canonical links, the sitemap and link previews |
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

## Organisations

Everything a team monitors belongs to an **organisation**: servers (and so their metrics and alerts), projects, webhooks and the subscription. People belong to organisations through **memberships**, and the role lives on the membership, so someone can be `SUPER_ADMIN` of their own organisation and `VIEWER` in a client's.

**Signing in**

- Accounts are global: one email and password, whatever organisations you're in.
- **Register** (`/register`) creates your account *and* a new organisation that you own (`SUPER_ADMIN`). The organisation name is optional and defaults to "*Your name*'s organisation".
- **Sign in** (`/login`) opens the organisation you joined first. The **switcher** in the top bar lists every organisation you're in, with your role in each, and switches to another or creates a new one.
- The current organisation is stored in the session cookie. If you're removed from it, your next request falls back to your oldest remaining membership. An account with no organisation left sees a screen to create one.

**Adding people.** There is no invite email. On the Users page an `ADMIN` either:

- adds an **existing account** by email (the password field is ignored and their password stays theirs), or
- creates a **new account** with a starting password. Pass it on yourself; they then change it under **Settings → Password**.

Removing someone takes them out of the organisation only; their account and other memberships stay. Their live connection closes at once.

**Leaving and deleting**, both under Settings. Anyone can leave an organisation, except its only `SUPER_ADMIN`, who must first make someone else one. A `SUPER_ADMIN` can delete the organisation by typing its name; its servers, metrics, alerts, projects, webhooks and memberships go with it, permanently.

**Deleting your account**, also under Settings, needs your password. An organisation where you are the only member goes with it. It is refused while you are the only `SUPER_ADMIN` of an organisation with other members. Projects you own pass to the organisation's longest-standing `SUPER_ADMIN`; servers and alerts stay.

**Isolation.** Every query is filtered by the current organisation. A record from another organisation answers `404`, exactly as if it didn't exist, and live events go only to the Socket.io room `org:<id>`.

**Upgrading an existing database.** Migration `20261215000000_organizations` keeps all data: if any users or servers exist it creates an organisation named "Inframind", makes every existing user a member with the role they had, and moves all servers, projects, webhooks and subscriptions into it.

## Authentication and roles

**Sessions**

- `POST /api/auth/login` sets an `inframind_session` cookie containing an HS256 JWT. The cookie is `httpOnly` and `SameSite=Lax`, and `Secure` in production.
- The user and their membership are reloaded from the database on every request, so a role change, a removal or a deleted account takes effect immediately.
- Passwords are hashed with scrypt. The hash is excluded from every Prisma query by default; only the login flow asks for it.
- A wrong password and an unknown email get the same response and take the same time, so the API doesn't reveal which accounts exist.
- Anyone signed in can change their own password under Settings (`PUT /api/auth/password`). The current password is required, and a wrong one answers `400`, not `401`, so the session stays valid. A change **signs the user out everywhere else**: every token carries the user's `sessionVersion`, the change increments it, tokens with an older version are refused, and the user's open Socket.io connections are closed. The browser that made the change gets a fresh cookie and stays signed in.
- Someone who **forgot** their password gets a one-time link. An admin makes it with **Reset password** on the Users page and passes it on; no email service is involved. The link opens `/reset-password`, works once within 24 hours, and signs the person out everywhere. A new link replaces the last one, and only a hash of its token is stored.
  - Admins can do this only for members they manage who belong to **no other organisation**: a password opens all of an account's organisations. This is checked again when the link is used.
  - For everyone else (an only owner, or a member of several organisations), whoever runs the site makes the link with access to the database: `yarn reset-link someone@example.com https://<site>`. It uses the `DATABASE_URL` in `apps/inframind-backend/.env`. Make sure you know who is asking first.
- Login, register, password changes and resets are rate-limited per client IP. Going over the limit returns `429`.
- Socket.io connections must be signed in. In production the frontend (Vercel) and backend (Render) are different sites, so the browser can't send the session cookie to the backend. Instead it calls `POST /api/auth/socket-token` (through the proxied API, where the cookie works) and passes the result as `auth.token`. The token lasts 60 seconds, is fetched again for every reconnect, and is rejected as a session cookie. When both share a site (local dev) the cookie also works.

**Roles**, per organisation, from least to most privileged:

| Role | Can |
| --- | --- |
| `VIEWER` | Read servers, metrics, alerts, projects and the dashboard |
| `MEMBER` | Everything above, plus create and update servers, metrics and alerts, and manage **their own** projects |
| `ADMIN` | Everything above, plus rename the organisation, manage webhooks, subscriptions, any project, and members ranked **below** ADMIN |
| `SUPER_ADMIN` | Everything, including managing admins |

Additional rules:

- Self-registration creates a new organisation owned by the new user. It never joins an existing one; a `role` field in the request is ignored.
- Nobody can change their own role or remove themselves. Admins can change another member's role but not their name or email.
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

A route with no metadata requires a signed-in user with a current organisation, any role (`403` otherwise). `access({ signedIn: true })` needs only a session, for the routes that work before you're in an organisation (`/auth/me`, changing your password, deleting your account, creating and switching organisations). A whole router can set a default, as `users` and `subscriptions` do with `minRole: "ADMIN"`.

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
| POST | `/auth/register` | public | Create an account and its own organisation, and sign in |
| POST | `/auth/login` | public | Sign in (sets the cookie) |
| POST | `/auth/logout` | public | Sign out (clears the cookie) |
| GET | `/auth/me` | session | The current user, organisation, role and all their organisations |
| PUT | `/auth/password` | session | Change your own password (`currentPassword`, `newPassword`) and end your other sessions; rate-limited |
| DELETE | `/auth/account` | session | Delete your own account (`password`); `403` while others would be left without an owner; rate-limited |
| POST | `/auth/password-reset` | public | Choose a new password with a reset link (`token`, `newPassword`); rate-limited |
| POST | `/organizations` | session | Create an organisation (you become `SUPER_ADMIN`) and switch to it |
| POST | `/organizations/:id/switch` | session | Switch the session to an organisation you belong to |
| PUT | `/organizations/current` | ADMIN | Rename the current organisation |
| POST | `/organizations/current/leave` | signed in | Leave it and switch to another (`403` for its only SUPER_ADMIN) |
| DELETE | `/organizations/current` | SUPER_ADMIN | Delete it and everything in it; needs `confirmName` |
| GET | `/dashboard/summary` | signed in | Counts, alert breakdown, 24h averages |
| GET | `/servers` | signed in | List; filter `status`, paginate with `limit`/`offset` |
| GET | `/servers/:id` | signed in | One server with its 10 latest metrics and 5 latest alerts |
| POST | `/servers` | MEMBER | Create (creator recorded) |
| PUT | `/servers/:id` | MEMBER | Update |
| DELETE | `/servers/:id` | MEMBER | Delete, together with its metrics and alerts |
| GET | `/servers/:id/alert-limits` | signed in | The limits at which the server raises alerts |
| PUT | `/servers/:id/alert-limits` | MEMBER | Set the server's own limits (`limits`), or `null` for the defaults |
| GET | `/metrics` | signed in | List; filter `serverId`, paginate |
| GET | `/metrics/:id` | signed in | One metric |
| GET | `/metrics/server/:serverId/latest` | signed in | Latest `limit` readings (default 24), oldest first |
| GET | `/metrics/server/:serverId/history` | signed in | Average and peak per step over `range` (`1h`, `24h`, `7d`, `30d`), oldest first |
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
| POST | `/webhooks/:id/test` | ADMIN | Send a sample alert now; `400` with the reason if it isn't delivered |
| DELETE | `/webhooks/:id` | ADMIN | Delete |
| GET | `/projects` | signed in | List, with owners |
| GET | `/projects/:id` | signed in | One project |
| POST | `/projects` | MEMBER | Create, owned by the caller |
| PUT | `/projects/:id` | owner or ADMIN | Rename |
| DELETE | `/projects/:id` | owner or ADMIN | Delete |
| GET | `/users` | ADMIN | Members of the current organisation |
| GET | `/users/:id` | ADMIN | One member |
| POST | `/users` | ADMIN | Add an existing account by email, or create one with a starting password |
| POST | `/users/:id/password-reset` | ADMIN | Make a one-time password reset link for a member |
| PUT | `/users/:id` | ADMIN | Change a member's role, or your own name and email |
| DELETE | `/users/:id` | ADMIN | Remove from the organisation (the account stays) |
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

Every recorded metric is checked against the server's alert limits (`src/services/anomaly.ts`). These are the defaults (`DEFAULT_ALERT_LIMITS` in the contract):

| Metric | WARNING at | CRITICAL at |
| --- | --- | --- |
| CPU | 70% | 85% |
| Memory | 75% | 90% |
| Network | 80% | 95% |
| Disk | 80% | 92% |

- A server can have **its own limits**: **Alert limits** on the Servers page (MEMBER and above). Useful for a database that always sits at 85% memory. A metric can also be switched off, so it never raises an alert.
- New limits apply from the next reading. Alerts they no longer call for are resolved after the usual five minutes.
- Each metric over a threshold creates one alert of that severity, typed `cpu`, `memory`, `network` or `disk`.
- If **three or more** metrics are at warning level or above at the same time, an extra `CRITICAL` alert of type `anomaly` reports likely resource contention.

**Readings from an agent** keep arriving, so a single high one isn't enough to act on (`src/services/alerting.ts`):

- A metric has to stay over its threshold for **1 minute** before it raises an alert. Short spikes are ignored.
- While an alert is unresolved, the same problem raises no second one, unless it goes from `WARNING` to `CRITICAL`.
- After **5 minutes** back below the threshold, the alert is resolved and webhooks get a recovery message.
- A `CRITICAL` anomaly marks the server `DEGRADED`. It goes back to `ONLINE` when the metric has recovered and no `CRITICAL` alert is left unresolved.
- The waiting times are kept in memory, so they start again when the backend restarts.

**Readings sent by a signed-in user** (`POST /api/metrics`) are one-offs: they raise alerts at once, a new `CRITICAL` one marks the server `DEGRADED`, and nothing is resolved automatically.

- `getRecommendation(type, severity)` returns suggested remediation text for each case.

**Unusual usage** (`src/services/baseline.ts`) needs no limits. For each server and metric, the backend works out the level usage stayed below 99.5% of the time in the last 14 days, and again every 6 hours.

- A reading 15 percentage points or more above that level is unusual. After **10 minutes** of them, one `WARNING` alert of type `unusual` says which metric it is and what is normal. It resolves like the others.
- It starts after **3 days** of readings. Something that happens every day for longer than about 7 minutes, such as a nightly backup, counts as normal.
- A metric over its warning limit already has an alert, and one that is switched off gets none.

## Real-time events

The backend sends these Socket.io events to the signed-in clients of the organisation that owns the server (room `org:<id>`):

| Event | Payload | When |
| --- | --- | --- |
| `new_metric` | Metric | A reading is recorded |
| `new_alert` | Alert | An alert is created, either directly or by anomaly detection |
| `alert_updated` | Alert (with server) | An alert changes |
| `alert_deleted` | alert id | An alert is deleted |
| `server_updated` | Server | A server is updated, or its status changes |
| `server_deleted` | server id | A server is deleted |

Browsers must connect with `withCredentials: true` so the session cookie is sent. Connections without a valid session are refused with `Authentication required`.

## Connecting a server

1. On the Servers page, add the server and choose **Connect agent**. The key is shown once.
2. Run the command it shows on that server:

```bash
curl -fsSL https://<backend>/install.sh | \
  sudo INFRAMIND_URL=https://<backend> \
  INFRAMIND_AGENT_KEY=imk_… sh
```

The installer (`agent/install.sh`) needs Linux with systemd, and Node.js 18.15+ installed system-wide (not with nvm; Ubuntu 22.04's own package is too old). If Node.js is missing or too old, the installer says how to get it. It sends a test reading first and installs nothing if that fails. The service is `inframind-agent`: read its log with `journalctl -u inframind-agent -f`. To replace a key, run the new command. To remove the agent:

```bash
curl -fsSL https://<backend>/install.sh | sudo sh -s uninstall
```

Without systemd, download `https://<backend>/agent.mjs` and run it with `node` and the same two variables. The backend serves both files from `agent/`. The agent stops, and the service doesn't retry, when its key is revoked or replaced.

The agent sends a reading every 60 seconds. To change that, add a line such as `INFRAMIND_INTERVAL=15` to `/etc/inframind-agent.env` and run `sudo systemctl restart inframind-agent`. Shorter intervals fill the database faster: every 15 seconds takes about 38 MB per server for 30 days, instead of 10 MB. Running the installer again removes the line.

## Webhooks

When a reading raises alerts, a server goes offline, or either is over, each **active** webhook gets a `POST`. The URL decides the format:

| URL | Body |
| --- | --- |
| `https://hooks.slack.com/…` | Slack's `{ "text": "…" }`: one line per alert and a link to the dashboard |
| `https://discord.com/api/webhooks/…` | The same text as Discord's `{ "content": "…" }` |
| Anything else | `{ "server": "web-prod-01", "alerts": [ { "type": "cpu", "severity": "CRITICAL", "message": "…" } ], "text": "…" }` |

Settings explains where to find a Slack or Discord URL. **Send test** posts a sample alert and shows why if it isn't delivered.

- When alerts end by themselves, the message says what recovered and how long it lasted. In the JSON format, `alerts` is then empty and the ended ones are listed under `resolved`.
- `events` says what a webhook is told about: `all`, or a comma-separated choice of `critical`, `warning`, `unusual`, `offline` and `recovered`. Other values answer `400`.
- `recovered` reports the end of the kinds of alert that were chosen, and nothing else.
- `critical_alert`, saved before events could be chosen, still works and means `critical,offline,recovered`.
- `localhost`, private and link-local addresses are refused, since anyone can register and add a webhook. Host names are not resolved, so a public name pointing at a private address is not caught.
- An endpoint has 5 seconds to answer; redirects are not followed.
- Delivery is fire-and-forget: failures are logged and never slow down or fail the metric request.

## Testing

```bash
yarn nx run inframind-backend:test
```

15 suites run against a mocked Prisma client:

- `admin.test.ts`: users, projects, subscriptions and the role rules.
- `infrastructure.test.ts`: servers, metrics, alerts, webhooks, dashboard, access control and error mapping.
- `auth.test.ts`: register, login, `/me`, logout and cookie flags.
- `password-reset.test.ts`: who may make a reset link, and when one works.
- `rate-limit.test.ts`: login throttling.
- `retention.test.ts`: deleting old readings.
- `organizations.test.ts`: isolation between organisations; creating, switching, renaming, leaving and deleting them.
- `webhooks.test.ts`: message formats, refused URLs, chosen events, delivery and test messages.
- `baseline.test.ts`: learning what is normal, and alerts for unusual usage.
- `account.test.ts`: deleting your own account.
- `agent.test.ts` and `agent-files.test.ts`: agent keys, readings and heartbeat; the served agent and installer.
- `alert-limits.test.ts`: default and per-server alert limits.
- `alerting.test.ts`: when alerts from an agent are raised and resolved, recovery messages, and metric history.
- `socket.test.ts`: signed-in Socket.io connections (session cookie or socket token), using a real server.

Because responses are validated against the contract, a test also fails if a handler returns something the contract doesn't allow.

## Development workflow

- **Branches:** work on a feature branch and open a pull request into `develop`. Merging `develop` into `main` deploys to production.
- **Commits:** follow [Conventional Commits](https://www.conventionalcommits.org), e.g. `feat(auth): add password reset`. commitlint enforces this, and `.gitmessage` is a template.
- **Pre-commit:** Husky runs `nx run-many -t lint` across all projects. A lint error blocks the commit.
- **Secrets:** `.env` files and `*.db` files are git-ignored. Only `.env.example` is committed.

## Roadmap

- [x] **Phase 1: one shared contract.** `@inframind/contract`, enums aligned with Prisma, typed controllers, request and response validation, generated OpenAPI.
- [x] **Phase 2: authentication.** Cookie sessions, roles, contract-declared access rules, rate limiting, protected sockets (cookie or short-lived socket token).
- [x] **Phase 3: frontend.** Typed ts-rest client, login and registration pages, role-aware pages and actions, user management, the session-aware socket.
- [ ] **Phase 4: intelligence and alerting.**
  - [x] Metrics agent (`agent/inframind-agent.mjs`), per-server agent keys and server heartbeat.
  - [x] Alerts that wait out short spikes and resolve by themselves, with recovery messages.
  - [x] Metric history up to 30 days.
  - [x] Alert limits per server.
  - [x] Alerts for usage that is unusual for a server, learned from its own readings.
  - [x] A choice of events per webhook.
  - [ ] Billing on top of subscriptions.
- [ ] **Phase 5: production.**
  - [x] Postgres on Neon, with Prisma migrations.
  - [x] Deployment: backend on Render (Docker), frontend on Vercel.
  - [x] CI on GitHub Actions: build (with type checks), lint and backend tests on every push to `main` and `develop` and on every pull request.
  - [x] Hardened Docker images: smaller, unprivileged, read-only, and checked in CI.
  - [x] Multi-organisation: organisations, memberships with per-organisation roles, an organisation switcher, isolated data and live events.

Open design questions:

- Should registration include **email/OTP verification**? A draft exists in `libs/contract/src/client`.
