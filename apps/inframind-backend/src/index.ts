import { env } from "./config/env"; // first: validates configuration
import http from "http";
import cors from "cors";
import express, { Express, Request, RequestHandler, Response } from "express";
import swaggerUi from "swagger-ui-express";
import prisma from "./db";
import agentFiles from "./agent-files";
import router from "./router";
import { initSocket } from "./socket";
import { startOfflineMonitor } from "./services/heartbeat";
import { startMetricCleanup } from "./services/retention";
import { buildOpenApiDocument } from "./config/openapi";

const port = env.port;
const frontendOrigin = env.frontendOrigin;

const app: Express = express();
const httpServer = http.createServer(app);
initSocket(httpServer, frontendOrigin);

// Trust X-Forwarded-For only from a proxy on this machine (the Next.js dev
// rewrite), so rate limits see real client IPs. Override with TRUST_PROXY.
// A number means "trust this many hops" (e.g. 2 behind Vercel + Render).
const trustProxy = process.env.TRUST_PROXY ?? "loopback";
app.set(
  "trust proxy",
  /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy,
);
app.use(cors({ origin: frontendOrigin, credentials: true }));
app.use(express.json());

// API docs, generated from the shared contract
// PUBLIC_URL overrides; Render sets RENDER_EXTERNAL_URL automatically.
const publicUrl =
  process.env.PUBLIC_URL ||
  process.env.RENDER_EXTERNAL_URL ||
  `http://localhost:${port}`;
const openApiDocument = buildOpenApiDocument(publicUrl);
app.get("/api-docs.json", (_req: Request, res: Response) => {
  res.json(openApiDocument);
});
// swagger-ui-express ships handlers typed against a different @types/express
// copy; they are plain Express middleware at runtime.
app.use(
  "/api-docs",
  swaggerUi.serve as unknown as RequestHandler[],
  swaggerUi.setup(openApiDocument, {
    customCss: ".swagger-ui .topbar { display: none }",
    customSiteTitle: "Inframind API Docs",
  }) as unknown as RequestHandler,
);

app.get("/api/health", (_req: Request, res: Response) => {
  res
    .status(200)
    .json({ status: "healthy", timestamp: new Date().toISOString() });
});

// The agent and its installer: /agent.mjs and /install.sh
app.use(agentFiles);

// Every other /api route is defined by @inframind/contract (see router.ts)
app.use("/api", router);

app.get("/", (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: "Inframind Backend API",
    version: "1.0.0",
    docs: "/api-docs",
    health: "/api/health",
  });
});

app.use("/api", (_req: Request, res: Response) => {
  res.status(404).json({ success: false, error: "Route not found" });
});

startOfflineMonitor(env.agentOfflineAfterSeconds);
startMetricCleanup(env.metricRetentionDays);

const server = httpServer.listen(port, () => {
  console.log(`\n🚀 Inframind Backend API`);
  console.log(`   Server:  http://localhost:${port}`);
  console.log(`   Swagger: http://localhost:${port}/api-docs`);
  console.log(`   Health:  http://localhost:${port}/api/health\n`);
});

const shutdown = (signal: string) => {
  console.log(`\n🛑 ${signal} received, shutting down gracefully...`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
};
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
