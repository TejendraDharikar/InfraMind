import {
  accounts,
  buildApp,
  clientFor,
  fixtures,
  prismaMock,
  useUserDirectory,
} from "./support";
import { hashAgentKey } from "../services/agent-keys";
import { forgetAgentServers } from "../services/agent-servers";
import {
  forgetReports,
  markSeen,
  markSilentServersOffline,
  resumeWatching,
  watchServer,
  withLastSeen,
} from "../services/heartbeat";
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

beforeEach(() => {
  useUserDirectory();
  // Both are kept in memory between requests.
  forgetAgentServers();
  forgetReports();
});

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
    prismaMock.metric.create.mockResolvedValue(metric);

    const res = await report().expect(201);

    expect(res.body.data.serverId).toBe("s1");
    expect(prismaMock.metric.create).toHaveBeenCalledWith({
      data: { ...reading, serverId: "s1" },
    });
    expect(prismaMock.server.update).toHaveBeenCalledWith({
      where: { id: "s1" },
      data: { lastSeenAt: expect.any(Date) },
      select: { id: true },
    });
    expect(prismaMock.alert.updateMany).not.toHaveBeenCalled();
  });

  it("needs only the insert for the readings that follow", async () => {
    useAgentKey();
    prismaMock.metric.create.mockResolvedValue(metric);

    for (let i = 0; i < 3; i++) await report().expect(201);

    expect(prismaMock.metric.create).toHaveBeenCalledTimes(3);
    expect(prismaMock.server.findUnique).toHaveBeenCalledTimes(1);
    expect(prismaMock.server.update).toHaveBeenCalledTimes(1);
    expect(prismaMock.alert.findMany).not.toHaveBeenCalled();
  });

  it("checks the unresolved alerts when a reading is abnormal", async () => {
    useAgentKey();
    prismaMock.metric.create.mockResolvedValue(metric);
    prismaMock.alert.findMany.mockResolvedValue([
      { type: "cpu", severity: "CRITICAL" },
    ]);
    await report()
      .send({ ...reading, cpuUsage: 99 })
      .expect(201);
    expect(prismaMock.alert.findMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.alert.create).not.toHaveBeenCalled();
  });

  it("stops accepting a key the moment it is revoked, replaced or its server deleted", async () => {
    prismaMock.metric.create.mockResolvedValue(metric);
    prismaMock.server.count.mockResolvedValue(1);
    prismaMock.server.update.mockResolvedValue(server);
    prismaMock.server.delete.mockResolvedValue(server);
    const changes = [
      () => asMember.delete("/api/servers/s1/agent-key").expect(200),
      () => asMember.post("/api/servers/s1/agent-key").expect(201),
      () => asMember.delete("/api/servers/s1").expect(200),
    ];
    for (const change of changes) {
      useAgentKey();
      await report().expect(201);
      await change();
      prismaMock.server.findUnique.mockResolvedValue(null);
      await report().expect(401);
    }
  });

  it("doesn't keep a key lookup that a revoke overtook", async () => {
    prismaMock.metric.create.mockResolvedValue(metric);
    prismaMock.server.findUnique.mockImplementationOnce(async () => {
      forgetAgentServers(); // the revoke lands while the lookup is running
      return server;
    });
    await report().expect(201);
    prismaMock.server.findUnique.mockResolvedValue(null);
    await report().expect(401);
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
  const T0 = new Date("2026-12-01T10:00:00.000Z");
  const at = (seconds: number) => new Date(T0.getTime() + seconds * 1000);
  const watched = { ...server, agentKeyPrefix: "imk_aaaaaaaa" };

  beforeEach(() => {
    prismaMock.server.update.mockResolvedValue({
      ...watched,
      status: "OFFLINE",
    });
    prismaMock.alert.create.mockResolvedValue({
      ...alert,
      type: "offline",
      severity: "CRITICAL",
    });
    prismaMock.webhook.findMany.mockResolvedValue([]);
  });

  it("stores the last-seen time once a minute, and shows the exact one", async () => {
    for (let s = 0; s <= 75; s += 15) await markSeen(watched, at(s));
    expect(
      prismaMock.server.update.mock.calls.map(([{ data }]) => data.lastSeenAt),
    ).toEqual([at(0), at(60)]);
    expect(withLastSeen({ ...watched, lastSeenAt: at(60) }).lastSeenAt).toEqual(
      at(75),
    );
  });

  it("stores the last-seen time again after a failed write", async () => {
    prismaMock.server.update.mockRejectedValueOnce(new Error("db down"));
    await expect(markSeen(watched, at(0))).rejects.toThrow("db down");
    await markSeen(watched, at(15));
    expect(prismaMock.server.update).toHaveBeenCalledTimes(2);
  });

  it("marks silent agent servers OFFLINE and raises one CRITICAL alert each", async () => {
    await markSeen(watched, at(0));
    await markSeen(watched, at(45)); // not stored
    prismaMock.server.findMany.mockResolvedValue([
      { ...watched, lastSeenAt: at(0) },
    ]);

    // Counted from the exact time, not the stored one.
    expect(await markSilentServersOffline(120, at(160))).toBe(0);
    expect(prismaMock.server.findMany).not.toHaveBeenCalled();

    expect(await markSilentServersOffline(120, at(166))).toBe(1);
    expect(prismaMock.server.findMany).toHaveBeenCalledWith({
      where: {
        id: { in: ["s1"] },
        agentKeyPrefix: { not: null },
        status: { not: "OFFLINE" },
      },
    });
    expect(prismaMock.server.update).toHaveBeenCalledWith({
      where: { id: "s1" },
      data: { status: "OFFLINE", lastSeenAt: at(45) },
    });
    expect(prismaMock.alert.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        serverId: "s1",
        type: "offline",
        severity: "CRITICAL",
        status: "OPEN",
      }),
    });

    expect(await markSilentServersOffline(120, at(400))).toBe(0);
    expect(prismaMock.server.findMany).toHaveBeenCalledTimes(1);
  });

  it("tries again when the database fails", async () => {
    await markSeen(watched, at(0));
    prismaMock.server.findMany.mockRejectedValueOnce(new Error("db down"));
    await expect(markSilentServersOffline(120, at(200))).rejects.toThrow();
    prismaMock.server.findMany.mockResolvedValue([
      { ...watched, lastSeenAt: at(0) },
    ]);
    expect(await markSilentServersOffline(120, at(230))).toBe(1);
  });

  it("asks the database nothing when every agent is reporting", async () => {
    await markSeen(watched, at(0));
    expect(await markSilentServersOffline(120, at(100))).toBe(0);
    expect(prismaMock.server.findMany).not.toHaveBeenCalled();
    expect(prismaMock.alert.create).not.toHaveBeenCalled();
  });

  it("stops watching a server that was deleted or lost its key", async () => {
    await markSeen(watched, at(0));
    prismaMock.server.findMany.mockResolvedValue([]);
    expect(await markSilentServersOffline(120, at(200))).toBe(0);
    expect(await markSilentServersOffline(120, at(230))).toBe(0);
    expect(prismaMock.server.findMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.alert.create).not.toHaveBeenCalled();
  });

  it("leaves a server alone when another instance heard from it", async () => {
    await markSeen(watched, at(0));
    prismaMock.server.findMany.mockResolvedValue([
      { ...watched, lastSeenAt: at(190) },
    ]);
    expect(await markSilentServersOffline(120, at(200))).toBe(0);
    expect(prismaMock.server.update).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "OFFLINE" }),
      }),
    );
    expect(prismaMock.alert.create).not.toHaveBeenCalled();
  });

  it("still catches a server that went silent across a restart", async () => {
    const row = { ...watched, lastSeenAt: at(0) };
    prismaMock.server.findMany.mockResolvedValue([row]);
    await resumeWatching();
    // It may have reported up to a minute after the stored time.
    expect(await markSilentServersOffline(120, at(170))).toBe(0);
    expect(await markSilentServersOffline(120, at(190))).toBe(1);
    expect(prismaMock.server.update).toHaveBeenCalledWith({
      where: { id: "s1" },
      data: { status: "OFFLINE" },
    });
  });

  it("watches again when a silent server is set back to ONLINE by hand", async () => {
    const row = { ...watched, lastSeenAt: at(0) };
    prismaMock.server.findMany.mockResolvedValue([row]);
    watchServer({ ...row, status: "OFFLINE" });
    expect(await markSilentServersOffline(120, at(300))).toBe(0);
    watchServer(row);
    expect(await markSilentServersOffline(120, at(300))).toBe(1);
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
