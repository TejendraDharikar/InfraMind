import { DEFAULT_ALERT_LIMITS } from "@inframind/contract";
import { fixtures, prismaMock } from "./support";
import { forgetTracks } from "../services/alerting";
import {
  baselineOf,
  findUnusual,
  forgetBaselines,
  learnBaseline,
} from "../services/baseline";
import { recordAgentMetric } from "../services/metrics";

jest.mock("../db", () => ({
  __esModule: true,
  default: jest.requireActual("./support").prismaMock,
}));

const T0 = Date.parse("2026-12-20T10:00:00.000Z");
const HOUR = 60 * 60 * 1000;
const usual = {
  cpuUsage: 20,
  memoryUsage: 40,
  networkUsage: 5,
  diskUsage: 30,
};
const quiet = {
  cpuUsage: 10,
  memoryUsage: 35,
  networkUsage: 2,
  diskUsage: 30,
};
const learnedFrom = (hours: number) =>
  prismaMock.$queryRaw.mockResolvedValue([
    { first: new Date(T0 - hours * HOUR), ...usual },
  ]);
const background = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
  forgetBaselines();
  forgetTracks();
});

describe("learning what is normal", () => {
  it("needs three days of readings", async () => {
    learnedFrom(71);
    expect(await learnBaseline("s1", T0)).toBeNull();
    learnedFrom(72);
    expect(await learnBaseline("s1", T0)).toEqual(usual);
    prismaMock.$queryRaw.mockResolvedValue([{ first: null }]);
    expect(await learnBaseline("s1", T0)).toBeNull();
  });

  it("happens in the background, once every six hours", async () => {
    learnedFrom(100);
    expect(baselineOf("s1", T0)).toBeNull();
    baselineOf("s1", T0);
    await background();
    expect(baselineOf("s1", T0 + 5 * HOUR)).toEqual(usual);
    expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(1);

    // The old answer is good until the new one is there.
    expect(baselineOf("s1", T0 + 6 * HOUR)).toEqual(usual);
    expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(2);
  });

  it("tries again after the database failed", async () => {
    const log = jest.spyOn(console, "error").mockImplementation();
    prismaMock.$queryRaw.mockRejectedValueOnce(new Error("down"));
    baselineOf("s1", T0);
    await background();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
    learnedFrom(100);
    baselineOf("s1", T0);
    await background();
    expect(baselineOf("s1", T0)).toEqual(usual);
  });
});

describe("spotting unusual usage", () => {
  const find = (usage: Partial<typeof usual>, limits = {}) =>
    findUnusual(
      { ...quiet, ...usage },
      usual,
      { ...DEFAULT_ALERT_LIMITS, ...limits },
      "web-1",
    );

  it("needs usage well above normal", () => {
    expect(find({ cpuUsage: 34 }).anomalies).toEqual([]);
    expect(find({ cpuUsage: 35 }).anomalies).toEqual([
      {
        type: "unusual",
        severity: "WARNING",
        message:
          "📊 Unusual for web-1: CPU usage at 35.0%, normally below 20%.",
      },
    ]);
  });

  it("puts several metrics in one alert", () => {
    const { anomalies } = find({ cpuUsage: 40, networkUsage: 30 });
    expect(anomalies).toHaveLength(1);
    expect(anomalies[0].message).toContain("CPU usage at 40.0%");
    expect(anomalies[0].message).toContain("Network usage at 30.0%");
  });

  it("leaves out metrics that are switched off or have a limit alert", () => {
    expect(find({ cpuUsage: 40 }, { cpu: null }).anomalies).toEqual([]);
    expect(find({ cpuUsage: 40 }).covered).toBe(false);
    expect(find({ cpuUsage: 75 }).covered).toBe(true);
    const both = find({ cpuUsage: 75, networkUsage: 30 });
    expect(both.covered).toBe(false);
    expect(both.anomalies[0].message).not.toContain("CPU");
  });

  it("knows nothing before it has learned", () => {
    expect(
      findUnusual(
        { ...quiet, cpuUsage: 60 },
        null,
        DEFAULT_ALERT_LIMITS,
        "web-1",
      ).anomalies,
    ).toEqual([]);
  });
});

describe("alerts for unusual usage", () => {
  const created = () =>
    prismaMock.alert.create.mock.calls.map(([{ data }]) => data.type);
  let open: { id: string; type: string; severity: string; createdAt: Date }[];

  beforeEach(async () => {
    open = [];
    learnedFrom(100);
    baselineOf("s1", T0);
    await background();
    prismaMock.metric.create.mockResolvedValue(fixtures.metric);
    prismaMock.webhook.findMany.mockResolvedValue([]);
    prismaMock.alert.create.mockImplementation(async ({ data }) => {
      const row = { ...fixtures.alert, id: `a${open.length + 1}`, ...data };
      open.push(row);
      return row;
    });
    prismaMock.alert.findMany.mockImplementation(async ({ where }) =>
      open.filter((a) => !where.type || where.type.in.includes(a.type)),
    );
    prismaMock.alert.updateMany.mockImplementation(async ({ where }) => {
      open = open.filter((a) => !where.id.in.includes(a.id));
      return { count: 1 };
    });
  });

  /** One reading a minute, from minute `from` up to and including `to`. */
  const report = async (cpuUsage: number, from: number, to: number) => {
    for (let m = from; m <= to; m++) {
      await recordAgentMetric(
        { ...fixtures.server, alertLimits: null },
        { ...quiet, cpuUsage },
        new Date(T0 + m * 60_000),
      );
    }
  };

  it("raises one after ten minutes, and resolves it after five normal ones", async () => {
    await report(45, 0, 9);
    expect(created()).toEqual([]);
    await report(45, 10, 20);
    expect(created()).toEqual(["unusual"]);
    await report(10, 21, 25);
    expect(open).toHaveLength(1);
    await report(10, 26, 26);
    expect(open).toHaveLength(0);
  });

  it("raises only the limit alert when usage is over the limit", async () => {
    await report(75, 0, 20);
    expect(created()).toEqual(["cpu"]);
  });

  it("isn't over while usage climbs past the limit", async () => {
    await report(45, 0, 10);
    await report(75, 11, 20);
    expect(created()).toEqual(["unusual", "cpu"]);
    expect(open).toHaveLength(2);
  });
});
