import { prismaMock } from "./support";
import { retentionDays } from "../config/env";
import { deleteOldMetrics, startMetricCleanup } from "../services/retention";

jest.mock("../db", () => ({
  __esModule: true,
  default: jest.requireActual("./support").prismaMock,
}));

const MINUTE = 60 * 1000;

describe("deleting old readings", () => {
  it("works in batches until none are left", async () => {
    prismaMock.$executeRaw
      .mockResolvedValueOnce(5000)
      .mockResolvedValueOnce(5000)
      .mockResolvedValueOnce(12);
    expect(await deleteOldMetrics(30)).toBe(10012);
    expect(prismaMock.$executeRaw).toHaveBeenCalledTimes(3);
  });

  it("deletes nothing for a number of days that makes no sense", async () => {
    for (const days of [0, -1, 0.5, NaN])
      expect(await deleteOldMetrics(days)).toBe(0);
    expect(prismaMock.$executeRaw).not.toHaveBeenCalled();
  });

  it("reads the setting strictly", () => {
    expect(retentionDays(undefined)).toBe(30);
    expect(retentionDays("")).toBe(30);
    expect(retentionDays("90")).toBe(90);
    expect(retentionDays("0")).toBe(0);
    for (const bad of ["-1", "1.5", "30 days", "abc"]) {
      expect(() => retentionDays(bad)).toThrow("METRIC_RETENTION_DAYS");
    }
  });
});

describe("the clean-up schedule", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("runs five minutes after starting, then daily, and survives a failure", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    prismaMock.$executeRaw
      .mockRejectedValueOnce(new Error("db down"))
      .mockResolvedValue(0);
    startMetricCleanup(30);
    await jest.advanceTimersByTimeAsync(4 * MINUTE);
    expect(prismaMock.$executeRaw).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(2 * MINUTE);
    expect(prismaMock.$executeRaw).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(24 * 60 * MINUTE);
    expect(prismaMock.$executeRaw).toHaveBeenCalledTimes(2);
  });

  it("never runs when readings are kept forever", async () => {
    startMetricCleanup(0);
    await jest.advanceTimersByTimeAsync(48 * 60 * MINUTE);
    expect(prismaMock.$executeRaw).not.toHaveBeenCalled();
  });
});
