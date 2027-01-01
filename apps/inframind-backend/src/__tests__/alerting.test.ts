import {
  accounts,
  buildApp,
  clientFor,
  fixtures,
  prismaMock,
  useUserDirectory,
} from "./support";
import { forgetTracks } from "../services/alerting";
import { recordAgentMetric } from "../services/metrics";
import { recoveryText } from "../services/webhooks";

jest.mock("../db", () => ({
  __esModule: true,
  default: jest.requireActual("./support").prismaMock,
}));

const { metric, alert } = fixtures;
const T0 = Date.parse("2026-12-01T10:00:00.000Z");
const normal = {
  cpuUsage: 40,
  memoryUsage: 50,
  networkUsage: 10,
  diskUsage: 30,
};
const warm = { ...normal, cpuUsage: 75 };
const hot = { ...normal, cpuUsage: 95 };

/** A stand-in for the server and alert tables, enough for one server. */
let server: Omit<typeof fixtures.server, "status"> & { status: string };
type Row = Omit<typeof alert, "severity" | "status"> & {
  severity: string;
  status: string;
};
let alerts: Row[];
const fetchMock = jest.fn();

const unresolved = () => alerts.filter((a) => a.status !== "RESOLVED");

beforeEach(() => {
  forgetTracks();
  server = { ...fixtures.server };
  alerts = [];
  global.fetch = fetchMock;
  fetchMock.mockResolvedValue({ ok: true, status: 200 });
  prismaMock.metric.create.mockResolvedValue(metric);
  prismaMock.webhook.findMany.mockResolvedValue([fixtures.webhook]);
  prismaMock.server.update.mockImplementation(async ({ data }) => {
    server = { ...server, ...data };
    return server;
  });
  prismaMock.alert.create.mockImplementation(async ({ data }) => {
    const row = { ...alert, id: `a${alerts.length + 1}`, ...data };
    alerts.push(row);
    return row;
  });
  prismaMock.alert.findMany.mockImplementation(async ({ where }) =>
    unresolved().filter((a) => !where.type || where.type.in.includes(a.type)),
  );
  prismaMock.alert.updateMany.mockImplementation(async ({ where, data }) => {
    alerts = alerts.map((a) =>
      where.id.in.includes(a.id) ? { ...a, ...data } : a,
    );
    return { count: where.id.in.length };
  });
  prismaMock.alert.count.mockImplementation(
    async () => unresolved().filter((a) => a.severity === "CRITICAL").length,
  );
});

/** Sends a reading every 15 seconds from `from` up to and including `to`. */
const report = async (reading: typeof normal, from: number, to: number) => {
  for (let s = from; s <= to; s += 15) {
    await recordAgentMetric(server as never, reading, new Date(T0 + s * 1000));
  }
};

describe("alerts from agent readings", () => {
  it("ignores a spike shorter than a minute", async () => {
    await report(normal, 0, 60);
    await report(hot, 75, 120);
    await report(normal, 135, 600);
    expect(alerts).toEqual([]);
    expect(server.status).toBe("ONLINE");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("raises one alert once a metric has been high for a minute", async () => {
    await report(hot, 0, 45);
    expect(alerts).toEqual([]);
    await report(hot, 60, 300);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      type: "cpu",
      severity: "CRITICAL",
      status: "OPEN",
    });
    expect(server.status).toBe("DEGRADED");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("counts readings a minute apart, even when one is a little early", async () => {
    const at = (seconds: number, reading: typeof normal) =>
      recordAgentMetric(
        server as never,
        reading,
        new Date(T0 + seconds * 1000),
      );
    await at(0, hot);
    expect(alerts).toEqual([]);
    await at(59.2, hot);
    expect(unresolved()).toHaveLength(1);

    for (const s of [120, 180, 240, 300, 360]) await at(s, normal);
    expect(unresolved()).toHaveLength(1);
    await at(419.2, normal);
    expect(unresolved()).toEqual([]);
  });

  it("raises a warning first, and a critical alert when it gets worse", async () => {
    await report(warm, 0, 60);
    await report(hot, 75, 120);
    expect(alerts.map((a) => a.severity)).toEqual(["WARNING"]);
    expect(server.status).toBe("ONLINE");
    await report(hot, 135, 150);
    expect(alerts.map((a) => a.severity)).toEqual(["WARNING", "CRITICAL"]);
    expect(server.status).toBe("DEGRADED");
  });

  it("resolves after five normal minutes, brings the server back and says so", async () => {
    await report(hot, 0, 60);
    await report(normal, 75, 360);
    expect(unresolved()).toHaveLength(1);
    await report(normal, 375, 375);
    expect(unresolved()).toEqual([]);
    expect(alerts[0].resolvedAt).toEqual(new Date(T0 + 375_000));
    expect(server.status).toBe("ONLINE");

    await new Promise(setImmediate);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const body = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(body.alerts).toEqual([]);
    expect(body.resolved).toEqual([
      expect.objectContaining({ type: "cpu", severity: "CRITICAL" }),
    ]);
    expect(body.text).toContain("CPU usage is back to normal");
  });

  it("doesn't resolve while the metric keeps coming back", async () => {
    await report(hot, 0, 60);
    await report(normal, 75, 300);
    await report(hot, 315, 315);
    await report(normal, 330, 615);
    expect(unresolved()).toHaveLength(1);
    expect(server.status).toBe("DEGRADED");
  });

  it("reports the same problem again after it was resolved", async () => {
    await report(hot, 0, 60);
    await report(normal, 75, 375);
    await report(hot, 390, 450);
    expect(alerts.map((a) => a.status)).toEqual(["RESOLVED", "OPEN"]);
    expect(server.status).toBe("DEGRADED");
  });

  it("stays DEGRADED while another critical alert is unresolved", async () => {
    await report({ ...hot, diskUsage: 97 }, 0, 60);
    await report({ ...normal, diskUsage: 97 }, 75, 375);
    expect(unresolved().map((a) => a.type)).toEqual(["disk"]);
    expect(server.status).toBe("DEGRADED");
  });

  it("clears an alert left open by a restart, then leaves the database alone", async () => {
    alerts = [{ ...alert, severity: "CRITICAL", status: "ACKNOWLEDGED" }];
    server.status = "DEGRADED";
    await report(normal, 0, 300);
    expect(unresolved()).toEqual([]);
    expect(server.status).toBe("ONLINE");
    prismaMock.alert.findMany.mockClear();
    await report(normal, 315, 1200);
    expect(prismaMock.alert.findMany).not.toHaveBeenCalled();
  });

  it("tries to resolve again when the database fails", async () => {
    await report(hot, 0, 60);
    await report(normal, 75, 360);
    prismaMock.alert.updateMany.mockRejectedValueOnce(new Error("db down"));
    await expect(report(normal, 375, 375)).rejects.toThrow("db down");
    await report(normal, 390, 390);
    expect(unresolved()).toEqual([]);
  });
});

describe("recovery messages", () => {
  it("has one line per kind of alert, timed from when it started", () => {
    const at = (minutes: number) => new Date(T0 + minutes * 60_000);
    const row = (type: string, minutes: number) => ({
      type,
      severity: "WARNING",
      message: "",
      createdAt: at(minutes),
    });
    expect(
      recoveryText(
        "web-1",
        [row("cpu", 10), row("cpu", 0), row("offline", 5)],
        at(95),
      ),
    ).toBe(
      [
        "Inframind: web-1 has recovered",
        "✅ CPU usage is back to normal (after 1 h 35 min)",
        "✅ The server is reporting again (after 1 h 30 min)",
      ].join("\n"),
    );
  });
});

describe("metric history", () => {
  const asViewer = clientFor(buildApp(), accounts.viewer);
  beforeEach(() => useUserDirectory());

  it("returns averages and peaks per step", async () => {
    prismaMock.server.count.mockResolvedValue(1);
    prismaMock.$queryRaw.mockResolvedValue([
      {
        step: new Date(T0),
        cpuAvg: 40,
        cpuMax: 90,
        memoryAvg: 50,
        memoryMax: 60,
        networkAvg: 1,
        networkMax: 2,
        diskAvg: 30,
        diskMax: 31,
      },
    ]);
    const res = await asViewer
      .get("/api/metrics/server/s1/history?range=7d")
      .expect(200);
    expect(res.body.data).toEqual({
      range: "7d",
      stepSeconds: 7200,
      points: [
        {
          timestamp: new Date(T0).toISOString(),
          average: {
            cpuUsage: 40,
            memoryUsage: 50,
            networkUsage: 1,
            diskUsage: 30,
          },
          peak: {
            cpuUsage: 90,
            memoryUsage: 60,
            networkUsage: 2,
            diskUsage: 31,
          },
        },
      ],
    });
  });

  it("refuses an unknown range, and a server of another organisation", async () => {
    await asViewer.get("/api/metrics/server/s1/history?range=1y").expect(400);
    prismaMock.server.count.mockResolvedValue(0);
    await asViewer.get("/api/metrics/server/other/history").expect(404);
    expect(prismaMock.server.count).toHaveBeenCalledWith({
      where: { id: "other", organizationId: "org1" },
    });
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled();
  });
});
