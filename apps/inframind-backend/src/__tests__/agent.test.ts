import {
  accounts,
  buildApp,
  clientFor,
  fixtures,
  prismaMock,
  useUserDirectory,
} from "./support";
import { hashAgentKey } from "../services/agent-keys";
import { markSilentServersOffline } from "../services/heartbeat";
import { newAnomalies } from "../services/metrics";

jest.mock("../db", () => ({
  __esModule: true,
  default: jest.requireActual("./support").prismaMock,
}));

const app = buildApp();
const asMember = clientFor(app, accounts.member);
const asViewer = clientFor(app, accounts.viewer);
const anonymous = clientFor(app);

const { server, metric, alert } = fixtures;
const KEY = "imk_" + "a".repeat(43);
const reading = {
  cpuUsage: 40,
  memoryUsage: 50,
  networkUsage: 10,
  diskUsage: 30,
};

/** Makes prisma.server.findUnique answer agent-key lookups for `KEY` only. */
const useAgentKey = (
  overrides: { status?: "ONLINE" | "OFFLINE" | "DEGRADED" } = {},
) => {
  prismaMock.server.findUnique.mockImplementation(
    async ({ where }: { where: { agentKeyHash?: string } }) =>
      where.agentKeyHash === hashAgentKey(KEY)
        ? { ...server, agentKeyPrefix: KEY.slice(0, 12), ...overrides }
        : null,
  );
};

beforeEach(() => useUserDirectory());

describe("agent keys", () => {
  // s1 belongs to the member's organisation.
  beforeEach(() => prismaMock.server.count.mockResolvedValue(1));

  it("creates a key, stores only its hash and returns the key once", async () => {
    prismaMock.server.update.mockImplementation(
      async ({ data }: { data: { agentKeyPrefix: string } }) => ({
        ...server,
        agentKeyPrefix: data.agentKeyPrefix,
        // Even if the hash came back from the database, it must not leave.
        agentKeyHash: "leak",
      }),
    );

    const res = await asMember.post("/api/servers/s1/agent-key").expect(201);
    const { key, prefix, server: updated } = res.body.data;

    expect(key).toMatch(/^imk_[A-Za-z0-9_-]{43}$/);
    expect(key.startsWith(prefix)).toBe(true);
    expect(updated.agentKeyPrefix).toBe(prefix);
    expect(updated).not.toHaveProperty("agentKeyHash");
    expect(prismaMock.server.update).toHaveBeenCalledWith({
      where: { id: "s1" },
      data: { agentKeyHash: hashAgentKey(key), agentKeyPrefix: prefix },
    });
  });

  it("gives a different key each time", async () => {
    prismaMock.server.update.mockResolvedValue(server);
    const a = await asMember.post("/api/servers/s1/agent-key").expect(201);
    const b = await asMember.post("/api/servers/s1/agent-key").expect(201);
    expect(a.body.data.key).not.toBe(b.body.data.key);
  });

  it("revokes a key", async () => {
    prismaMock.server.update.mockResolvedValue(server);
    await asMember.delete("/api/servers/s1/agent-key").expect(200);
    expect(prismaMock.server.update).toHaveBeenCalledWith({
      where: { id: "s1" },
      data: { agentKeyHash: null, agentKeyPrefix: null },
    });
  });

  it("keeps key management to MEMBER and above", async () => {
    await asViewer.post("/api/servers/s1/agent-key").expect(403);
    await asViewer.delete("/api/servers/s1/agent-key").expect(403);
    await anonymous.post("/api/servers/s1/agent-key").expect(401);
  });

  it("returns 404 for a server outside the organisation", async () => {
    prismaMock.server.count.mockResolvedValue(0);
    await asMember.post("/api/servers/nope/agent-key").expect(404);
    expect(prismaMock.server.count).toHaveBeenCalledWith({
      where: { id: "nope", organizationId: "org1" },
    });
    expect(prismaMock.server.update).not.toHaveBeenCalled();
  });
});

describe("agent reports", () => {
  const report = (key = KEY) =>
    anonymous
      .post("/api/agent/metrics")
      .set("Authorization", `Bearer ${key}`)
      .send(reading);

  it("records a reading for the key’s server and marks it seen", async () => {
    useAgentKey();
    prismaMock.server.update.mockResolvedValue(server);
    prismaMock.metric.create.mockResolvedValue(metric);
    prismaMock.alert.findMany.mockResolvedValue([]);

    const res = await report().expect(201);

    expect(res.body.data.serverId).toBe("s1");
    expect(prismaMock.metric.create).toHaveBeenCalledWith({
      data: { ...reading, serverId: "s1" },
    });
    expect(prismaMock.server.update).toHaveBeenCalledWith({
      where: { id: "s1" },
      data: { lastSeenAt: expect.any(Date) },
    });
    expect(prismaMock.alert.updateMany).not.toHaveBeenCalled();
  });

  it("brings an OFFLINE server back ONLINE and resolves its offline alerts", async () => {
    useAgentKey({ status: "OFFLINE" });
    prismaMock.server.update.mockResolvedValue(server);
    prismaMock.metric.create.mockResolvedValue(metric);
    prismaMock.alert.findMany.mockResolvedValue([]);

    await report().expect(201);

    expect(prismaMock.server.update).toHaveBeenCalledWith({
      where: { id: "s1" },
      data: { lastSeenAt: expect.any(Date), status: "ONLINE" },
    });
    expect(prismaMock.alert.updateMany).toHaveBeenCalledWith({
      where: { serverId: "s1", type: "offline", status: { not: "RESOLVED" } },
      data: { status: "RESOLVED", resolvedAt: expect.any(Date) },
    });
  });

  it("rejects an unknown key, a missing key and a malformed header", async () => {
    useAgentKey();
    await report("imk_" + "b".repeat(43)).expect(401);
    await anonymous.post("/api/agent/metrics").send(reading).expect(401);
    await anonymous
      .post("/api/agent/metrics")
      .set("Authorization", KEY)
      .send(reading)
      .expect(401);
    expect(prismaMock.metric.create).not.toHaveBeenCalled();
  });

  it("does not accept a user session in place of a key", async () => {
    await asMember.post("/api/agent/metrics").send(reading).expect(401);
  });

  it("does not accept an agent key on user routes", async () => {
    useAgentKey();
    await anonymous
      .get("/api/servers")
      .set("Authorization", `Bearer ${KEY}`)
      .expect(401);
  });

  it("validates readings", async () => {
    useAgentKey();
    await report()
      .send({ ...reading, diskUsage: -1 })
      .expect(400);
  });
});

describe("offline detection", () => {
  const now = new Date("2026-12-01T10:10:00.000Z");

  it("marks silent agent servers OFFLINE and raises one CRITICAL alert each", async () => {
    prismaMock.server.findMany.mockResolvedValue([server]);
    prismaMock.server.update.mockResolvedValue({
      ...server,
      status: "OFFLINE",
    });
    prismaMock.alert.create.mockResolvedValue({
      ...alert,
      type: "offline",
      severity: "CRITICAL",
    });
    prismaMock.webhook.findMany.mockResolvedValue([]);

    expect(await markSilentServersOffline(120, now)).toBe(1);

    expect(prismaMock.server.findMany).toHaveBeenCalledWith({
      where: {
        agentKeyPrefix: { not: null },
        status: { not: "OFFLINE" },
        lastSeenAt: { lt: new Date("2026-12-01T10:08:00.000Z") },
      },
    });
    expect(prismaMock.server.update).toHaveBeenCalledWith({
      where: { id: "s1" },
      data: { status: "OFFLINE" },
    });
    expect(prismaMock.alert.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        serverId: "s1",
        type: "offline",
        severity: "CRITICAL",
        status: "OPEN",
      }),
    });
  });

  it("does nothing when every agent is reporting", async () => {
    prismaMock.server.findMany.mockResolvedValue([]);
    expect(await markSilentServersOffline(120, now)).toBe(0);
    expect(prismaMock.alert.create).not.toHaveBeenCalled();
  });
});

describe("alert de-duplication", () => {
  const warning = { type: "cpu", message: "", severity: "WARNING" as const };
  const critical = { ...warning, severity: "CRITICAL" as const };

  it("skips an anomaly already covered by an unresolved alert", () => {
    expect(
      newAnomalies([warning], [{ type: "cpu", severity: "WARNING" }]),
    ).toEqual([]);
    expect(
      newAnomalies([warning], [{ type: "cpu", severity: "CRITICAL" }]),
    ).toEqual([]);
    expect(
      newAnomalies([critical], [{ type: "cpu", severity: "CRITICAL" }]),
    ).toEqual([]);
  });

  it("keeps escalations and other metrics", () => {
    expect(
      newAnomalies([critical], [{ type: "cpu", severity: "WARNING" }]),
    ).toEqual([critical]);
    expect(
      newAnomalies([warning], [{ type: "memory", severity: "CRITICAL" }]),
    ).toEqual([warning]);
  });
});
