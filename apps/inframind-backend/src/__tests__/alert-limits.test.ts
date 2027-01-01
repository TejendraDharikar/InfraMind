import { Prisma } from "@prisma/client";
import { DEFAULT_ALERT_LIMITS, type TAlertLimits } from "@inframind/contract";
import {
  accounts,
  buildApp,
  clientFor,
  fixtures,
  prismaMock,
  useUserDirectory,
} from "./support";
import { alertLimitsOf } from "../services/alert-limits";
import { analyzeMetrics } from "../services/anomaly";
import { forgetAgentServers } from "../services/agent-servers";
import { forgetReports } from "../services/heartbeat";
import { forgetTracks } from "../services/alerting";

jest.mock("../db", () => ({
  __esModule: true,
  default: jest.requireActual("./support").prismaMock,
}));

const app = buildApp();
const asMember = clientFor(app, accounts.member);
const asViewer = clientFor(app, accounts.viewer);
const URL = "/api/servers/s1/alert-limits";
const own: TAlertLimits = {
  ...DEFAULT_ALERT_LIMITS,
  memory: { warning: 92, critical: 97 },
  network: null,
};
const reading = {
  cpuUsage: 10,
  memoryUsage: 88,
  networkUsage: 99,
  diskUsage: 10,
};

beforeEach(() => {
  useUserDirectory();
  forgetAgentServers();
  forgetReports();
  forgetTracks();
});

describe("checking readings against limits", () => {
  const found = (limits?: TAlertLimits) =>
    analyzeMetrics(reading, limits).map((a) => `${a.type}:${a.severity}`);

  it("uses the server's own limits, and skips a metric that is switched off", () => {
    expect(found()).toEqual(["memory:WARNING", "network:CRITICAL"]);
    expect(found(own)).toEqual([]);
    expect(found({ ...own, memory: { warning: 50, critical: 88 } })).toEqual([
      "memory:CRITICAL",
    ]);
  });

  it("doesn't count a switched-off metric towards a combined alert", () => {
    const high = {
      cpuUsage: 99,
      memoryUsage: 99,
      networkUsage: 99,
      diskUsage: 10,
    };
    expect(analyzeMetrics(high).map((a) => a.type)).toContain("anomaly");
    expect(analyzeMetrics(high, own).map((a) => a.type)).toEqual([
      "cpu",
      "memory",
    ]);
  });

  it("falls back to the defaults without limits, or with unreadable ones", () => {
    expect(alertLimitsOf(own)).toEqual(own);
    for (const stored of [
      null,
      undefined,
      {},
      { cpu: { warning: 90, critical: 10 } },
      "x",
    ]) {
      expect(alertLimitsOf(stored)).toEqual(DEFAULT_ALERT_LIMITS);
    }
  });
});

describe("alert limits API", () => {
  it("shows any member the limits in force", async () => {
    prismaMock.server.findFirst.mockResolvedValueOnce({ alertLimits: null });
    expect((await asViewer.get(URL).expect(200)).body.data).toEqual({
      limits: DEFAULT_ALERT_LIMITS,
      isDefault: true,
    });
    prismaMock.server.findFirst.mockResolvedValueOnce({ alertLimits: own });
    expect((await asViewer.get(URL).expect(200)).body.data).toEqual({
      limits: own,
      isDefault: false,
    });
    expect(prismaMock.server.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "s1", organizationId: "org1" } }),
    );
    prismaMock.server.findFirst.mockResolvedValueOnce(null);
    await asViewer.get(URL).expect(404);
  });

  it("saves limits, and clears them to go back to the defaults", async () => {
    prismaMock.server.count.mockResolvedValue(1);
    prismaMock.server.update.mockResolvedValueOnce({ alertLimits: own });
    await asMember.put(URL).send({ limits: own }).expect(200);
    expect(prismaMock.server.update.mock.calls[0][0].data).toEqual({
      alertLimits: own,
    });

    prismaMock.server.update.mockResolvedValueOnce({ alertLimits: null });
    const res = await asMember.put(URL).send({ limits: null }).expect(200);
    expect(prismaMock.server.update.mock.calls[1][0].data).toEqual({
      alertLimits: Prisma.DbNull,
    });
    expect(res.body.data.isDefault).toBe(true);
  });

  it("is for MEMBER and above, and for the organisation's own servers", async () => {
    await asViewer.put(URL).send({ limits: own }).expect(403);
    prismaMock.server.count.mockResolvedValue(0);
    await asMember.put(URL).send({ limits: own }).expect(404);
    expect(prismaMock.server.update).not.toHaveBeenCalled();
  });

  it("rejects limits that make no sense", async () => {
    const bad = [
      { ...own, cpu: { warning: 90, critical: 80 } },
      { ...own, cpu: { warning: 80, critical: 80 } },
      { ...own, cpu: { warning: 0, critical: 80 } },
      { ...own, cpu: { warning: 80, critical: 101 } },
      { cpu: own.cpu },
    ];
    for (const limits of bad)
      await asMember.put(URL).send({ limits }).expect(400);
  });

  it("applies new limits to the agent's next reading", async () => {
    const KEY = "imk_" + "a".repeat(43);
    let alertLimits: TAlertLimits | null = null;
    prismaMock.server.findUnique.mockImplementation(async () => ({
      ...fixtures.server,
      alertLimits,
    }));
    prismaMock.metric.create.mockResolvedValue(fixtures.metric);
    const report = () =>
      clientFor(app)
        .post("/api/agent/metrics")
        .set("Authorization", `Bearer ${KEY}`)
        .send(reading)
        .expect(201);

    await report();
    await report();
    expect(prismaMock.server.findUnique).toHaveBeenCalledTimes(1);
    expect(prismaMock.server.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ omit: { alertLimits: false } }),
    );

    prismaMock.server.count.mockResolvedValue(1);
    prismaMock.server.update.mockResolvedValue({ alertLimits: own });
    alertLimits = own;
    await asMember.put(URL).send({ limits: own }).expect(200);
    await report();
    expect(prismaMock.server.findUnique).toHaveBeenCalledTimes(2);
  });
});
