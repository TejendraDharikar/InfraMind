import {
  accounts,
  buildApp,
  clientFor,
  fixtures,
  ISO,
  prismaError,
  prismaMock,
  useUserDirectory,
} from "./support";

jest.mock("../db", () => ({
  __esModule: true,
  default: jest.requireActual("./support").prismaMock,
}));

const app = buildApp();
const api = clientFor(app, accounts.member);
const asAdmin = clientFor(app, accounts.admin);
const asViewer = clientFor(app, accounts.viewer);

beforeEach(() => useUserDirectory());
const { server, metric, alert, webhook } = fixtures;

describe("servers", () => {
  it("lists servers with pagination, coercing query strings", async () => {
    prismaMock.server.findMany.mockResolvedValue([
      { ...server, status: "DEGRADED" },
      { ...server, id: "s2", status: "DEGRADED" },
    ]);
    prismaMock.server.count.mockResolvedValue(7);
    prismaMock.$queryRaw.mockResolvedValue([metric]); // s1's newest reading

    const res = await api
      .get("/api/servers?status=DEGRADED&limit=5&offset=5")
      .expect(200);

    expect(res.body.pagination).toEqual({ total: 7, limit: 5, offset: 5 });
    expect(res.body.data[0].metrics[0].timestamp).toBe(ISO);
    expect(res.body.data[1].metrics).toEqual([]);
    expect(prismaMock.server.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: "org1", status: "DEGRADED" },
        take: 5,
        skip: 5,
      }),
    );
  });

  it("rejects an unknown status filter", async () => {
    await api.get("/api/servers?status=stable").expect(400);
  });

  it("gets a server with recent metrics and alerts", async () => {
    prismaMock.server.findFirst.mockResolvedValue({
      ...server,
      metrics: [metric],
      alerts: [alert],
    });
    const res = await api.get("/api/servers/s1").expect(200);
    expect(res.body.data.alerts[0].id).toBe("a1");
  });

  it("returns 404 for an unknown server", async () => {
    prismaMock.server.findFirst.mockResolvedValue(null);
    await api.get("/api/servers/nope").expect(404);
  });

  it("creates a server defaulting to ONLINE", async () => {
    prismaMock.server.create.mockResolvedValue(server);
    await api
      .post("/api/servers")
      .send({ name: "web-prod-01", hostName: "10.0.1.10" })
      .expect(201);
    expect(prismaMock.server.create).toHaveBeenCalledWith({
      data: {
        name: "web-prod-01",
        hostName: "10.0.1.10",
        status: "ONLINE",
        organizationId: "org1",
        userId: "member",
      },
    });
  });

  it("updates and deletes a server", async () => {
    prismaMock.server.count.mockResolvedValue(1);
    prismaMock.server.update.mockResolvedValue({
      ...server,
      status: "OFFLINE",
    });
    prismaMock.server.delete.mockResolvedValue(server);
    const res = await api
      .put("/api/servers/s1")
      .send({ status: "OFFLINE" })
      .expect(200);
    expect(res.body.data.status).toBe("OFFLINE");
    await api.delete("/api/servers/s1").expect(200);
  });

  it("refuses to send a response that breaks the contract", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    prismaMock.server.findFirst.mockResolvedValue({
      ...server,
      status: "stable",
    });
    const res = await api.get("/api/servers/s1").expect(500);
    expect(res.body).toEqual({
      success: false,
      error: "Internal server error",
    });
  });
});

describe("metrics", () => {
  it("lists metrics with pagination", async () => {
    prismaMock.metric.findMany.mockResolvedValue([metric]);
    prismaMock.metric.count.mockResolvedValue(1);
    const res = await api.get("/api/metrics?serverId=s1").expect(200);
    expect(res.body.pagination).toEqual({ total: 1, limit: 100, offset: 0 });
  });

  it("gets a metric, or 404", async () => {
    prismaMock.metric.findFirst.mockResolvedValueOnce(metric);
    await api.get("/api/metrics/m1").expect(200);
    prismaMock.metric.findFirst.mockResolvedValueOnce(null);
    await api.get("/api/metrics/nope").expect(404);
  });

  it("returns the latest metrics oldest-first with a count", async () => {
    const older = {
      ...metric,
      id: "m0",
      timestamp: new Date("2026-12-01T09:00:00Z"),
    };
    prismaMock.metric.findMany.mockResolvedValue([metric, older]);
    const res = await api.get("/api/metrics/server/s1/latest").expect(200);
    expect(res.body.data.map((m: { id: string }) => m.id)).toEqual([
      "m0",
      "m1",
    ]);
    expect(res.body.count).toBe(2);
    expect(prismaMock.metric.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 24 }),
    );
  });

  const reading = {
    serverId: "s1",
    cpuUsage: 40,
    memoryUsage: 50,
    networkUsage: 10,
    diskUsage: 30,
  };

  it("records a healthy metric without raising alerts", async () => {
    prismaMock.server.findFirst.mockResolvedValue(server);
    prismaMock.metric.create.mockResolvedValue(metric);
    const res = await api.post("/api/metrics").send(reading).expect(201);
    expect(res.body.data.alerts).toEqual([]);
    expect(prismaMock.alert.create).not.toHaveBeenCalled();
    expect(prismaMock.server.update).not.toHaveBeenCalled();
  });

  it("raises a CRITICAL alert and degrades the server on a spike", async () => {
    const spike = { ...reading, cpuUsage: 95 };
    const critical = { ...alert, severity: "CRITICAL", type: "cpu" };
    prismaMock.server.findFirst.mockResolvedValue(server);
    prismaMock.metric.create.mockResolvedValue({ ...metric, cpuUsage: 95 });
    prismaMock.alert.findMany.mockResolvedValue([]);
    prismaMock.alert.create.mockResolvedValue(critical);
    prismaMock.webhook.findMany.mockResolvedValue([]);
    prismaMock.server.update.mockResolvedValue({
      ...server,
      status: "DEGRADED",
    });

    const res = await api.post("/api/metrics").send(spike).expect(201);

    expect(prismaMock.alert.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        serverId: "s1",
        type: "cpu",
        severity: "CRITICAL",
        status: "OPEN",
      }),
    });
    expect(prismaMock.server.update).toHaveBeenCalledWith({
      where: { id: "s1" },
      data: { status: "DEGRADED" },
    });
    expect(res.body.data.alerts[0].severity).toBe("CRITICAL");
  });

  it("doesn't repeat an alert that is still unresolved", async () => {
    prismaMock.server.findFirst.mockResolvedValue(server);
    prismaMock.metric.create.mockResolvedValue({ ...metric, cpuUsage: 95 });
    prismaMock.alert.findMany.mockResolvedValue([
      { type: "cpu", severity: "CRITICAL" },
    ]);

    const res = await api
      .post("/api/metrics")
      .send({ ...reading, cpuUsage: 95 })
      .expect(201);

    expect(res.body.data.alerts).toEqual([]);
    expect(prismaMock.alert.create).not.toHaveBeenCalled();
    expect(prismaMock.alert.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { serverId: "s1", status: { not: "RESOLVED" } },
      }),
    );
  });

  it("returns 404 when recording for an unknown server", async () => {
    prismaMock.server.findFirst.mockResolvedValue(null);
    await api.post("/api/metrics").send(reading).expect(404);
    expect(prismaMock.metric.create).not.toHaveBeenCalled();
  });

  it("rejects readings outside 0-100", async () => {
    await api
      .post("/api/metrics")
      .send({ ...reading, cpuUsage: 140 })
      .expect(400);
  });
});

describe("alerts", () => {
  it("lists alerts filtered by status and severity", async () => {
    prismaMock.alert.findMany.mockResolvedValue([{ ...alert, server }]);
    prismaMock.alert.count.mockResolvedValue(1);
    const res = await api
      .get("/api/alerts?status=OPEN&severity=WARNING")
      .expect(200);
    expect(res.body.data[0].server.name).toBe(server.name);
    expect(prismaMock.alert.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          server: { organizationId: "org1" },
          status: "OPEN",
          severity: "WARNING",
        },
      }),
    );
  });

  it("rejects the old lowercase status values", async () => {
    await api.get("/api/alerts?status=open").expect(400);
  });

  it("gets an alert, or 404", async () => {
    prismaMock.alert.findFirst.mockResolvedValueOnce(alert);
    await api.get("/api/alerts/a1").expect(200);
    prismaMock.alert.findFirst.mockResolvedValueOnce(null);
    await api.get("/api/alerts/nope").expect(404);
  });

  it("creates an alert, defaulting status to OPEN", async () => {
    prismaMock.server.findFirst.mockResolvedValue(server);
    prismaMock.alert.create.mockResolvedValue(alert);
    await api
      .post("/api/alerts")
      .send({
        serverId: "s1",
        type: "cpu",
        message: "hot",
        severity: "WARNING",
      })
      .expect(201);
    expect(prismaMock.alert.create.mock.calls[0][0].data.status).toBe("OPEN");
  });

  it("returns 404 when alerting on an unknown server", async () => {
    prismaMock.server.findFirst.mockResolvedValue(null);
    await api
      .post("/api/alerts")
      .send({ serverId: "x", type: "cpu", message: "hot", severity: "INFO" })
      .expect(404);
  });

  it("stamps resolvedAt when resolving and clears it when reopening", async () => {
    prismaMock.alert.count.mockResolvedValue(1);
    prismaMock.alert.update.mockResolvedValue({
      ...alert,
      status: "RESOLVED",
      resolvedAt: new Date(),
    });
    await api.put("/api/alerts/a1").send({ status: "RESOLVED" }).expect(200);
    expect(
      prismaMock.alert.update.mock.calls[0][0].data.resolvedAt,
    ).toBeInstanceOf(Date);

    prismaMock.alert.update.mockResolvedValue(alert);
    await api.put("/api/alerts/a1").send({ status: "OPEN" }).expect(200);
    expect(prismaMock.alert.update.mock.calls[1][0].data.resolvedAt).toBeNull();
  });

  it("deletes an alert", async () => {
    prismaMock.alert.count.mockResolvedValue(1);
    prismaMock.alert.delete.mockResolvedValue(alert);
    await api.delete("/api/alerts/a1").expect(200);
  });
});

describe("webhooks", () => {
  it("lists webhooks", async () => {
    prismaMock.webhook.findMany.mockResolvedValue([webhook]);
    const res = await asAdmin.get("/api/webhooks").expect(200);
    expect(res.body.data[0].url).toBe(webhook.url);
  });

  it("creates a webhook, active by default", async () => {
    prismaMock.webhook.create.mockResolvedValue(webhook);
    await asAdmin
      .post("/api/webhooks")
      .send({ name: "Slack", url: webhook.url, events: "all" })
      .expect(201);
    expect(prismaMock.webhook.create.mock.calls[0][0].data.isActive).toBe(true);
  });

  it("rejects an invalid URL", async () => {
    await asAdmin
      .post("/api/webhooks")
      .send({ name: "Bad", url: "nope", events: "all" })
      .expect(400);
  });

  it("updates, toggles and deletes a webhook", async () => {
    prismaMock.webhook.update.mockResolvedValue({
      ...webhook,
      isActive: false,
    });
    prismaMock.webhook.findFirst.mockResolvedValue(webhook);
    prismaMock.webhook.delete.mockResolvedValue(webhook);

    await asAdmin.put("/api/webhooks/w1").send({ name: "Ops" }).expect(200);
    const res = await asAdmin.put("/api/webhooks/w1/toggle").expect(200);
    expect(res.body.data.isActive).toBe(false);
    expect(prismaMock.webhook.update).toHaveBeenLastCalledWith({
      where: { id: "w1" },
      data: { isActive: false },
    });
    await asAdmin.delete("/api/webhooks/w1").expect(200);
  });

  it("returns 404 when toggling an unknown webhook", async () => {
    prismaMock.webhook.findFirst.mockResolvedValue(null);
    await asAdmin.put("/api/webhooks/nope/toggle").expect(404);
  });
});

describe("dashboard", () => {
  it("summarises servers, open alerts and 24h averages", async () => {
    prismaMock.server.groupBy.mockResolvedValue([
      { status: "ONLINE", _count: { _all: 2 } },
      { status: "OFFLINE", _count: { _all: 1 } },
    ]);
    prismaMock.alert.groupBy.mockResolvedValue([
      { severity: "CRITICAL", _count: { _all: 2 } },
      { severity: "WARNING", _count: { _all: 3 } },
      { severity: "INFO", _count: { _all: 1 } },
    ]);
    prismaMock.metric.aggregate.mockResolvedValue({
      _avg: {
        cpuUsage: 41.236,
        memoryUsage: 50,
        networkUsage: null,
        diskUsage: 30,
      },
      _count: { _all: 96 },
    });

    const res = await api.get("/api/dashboard/summary").expect(200);

    expect(res.body.data).toEqual({
      summary: {
        totalServers: 3,
        totalAlerts: 6,
        criticalAlerts: 2,
        warningAlerts: 3,
      },
      serverStatus: { online: 2, degraded: 0, offline: 1 },
      metrics: {
        average: { cpu: 41.24, memory: 50, network: 0, disk: 30 },
        recentDataPoints: 96,
      },
    });
  });
});

describe("errors", () => {
  it("turns unexpected failures into a 500 in the error shape", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    prismaMock.webhook.findMany.mockRejectedValue(new Error("db down"));
    const res = await asAdmin.get("/api/webhooks").expect(500);
    expect(res.body).toEqual({
      success: false,
      error: "Internal server error",
    });
  });

  it("maps a missing record on delete to 404", async () => {
    prismaMock.alert.count.mockResolvedValue(1);
    prismaMock.alert.delete.mockRejectedValue(prismaError("P2025"));
    await api.delete("/api/alerts/nope").expect(404);
  });
});

describe("access control", () => {
  it("requires a session for every infrastructure route", async () => {
    const anonymous = clientFor(app);
    for (const path of [
      "/api/servers",
      "/api/metrics",
      "/api/alerts",
      "/api/dashboard/summary",
    ]) {
      const res = await anonymous.get(path).expect(401);
      expect(res.body).toEqual({
        success: false,
        error: "Authentication required",
      });
    }
  });

  it("rejects a forged session cookie", async () => {
    await clientFor(app)
      .get("/api/servers")
      .set("Cookie", "inframind_session=not-a-real-token")
      .expect(401);
  });

  it("rejects a session whose user no longer exists", async () => {
    await clientFor(app, { id: "deleted-user" })
      .get("/api/servers")
      .expect(401);
  });

  it("lets VIEWER read but not write", async () => {
    prismaMock.server.findMany.mockResolvedValue([]);
    prismaMock.server.count.mockResolvedValue(0);
    await asViewer.get("/api/servers").expect(200);

    const res = await asViewer
      .post("/api/servers")
      .send({ name: "x", hostName: "y" })
      .expect(403);
    expect(res.body.error).toBe("Requires the MEMBER role or higher");
    await asViewer
      .put("/api/alerts/a1")
      .send({ status: "RESOLVED" })
      .expect(403);
    expect(prismaMock.server.create).not.toHaveBeenCalled();
  });

  it("keeps webhooks (whose URLs are secrets) to ADMIN", async () => {
    await api.get("/api/webhooks").expect(403);
    await api
      .post("/api/webhooks")
      .send({ name: "x", url: "https://example.com", events: "all" })
      .expect(403);
  });

  it("refuses a project outside the organisation", async () => {
    prismaMock.project.count.mockResolvedValue(0);
    await api
      .post("/api/servers")
      .send({ name: "x", hostName: "y", projectId: "ghost" })
      .expect(404);
    expect(prismaMock.project.count).toHaveBeenCalledWith({
      where: { id: "ghost", organizationId: "org1" },
    });
    expect(prismaMock.server.create).not.toHaveBeenCalled();
  });
});
