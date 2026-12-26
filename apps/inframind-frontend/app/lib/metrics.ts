import { CRITICAL_AT } from "./status";
import type { MetricHistory } from "./api";

export type MetricKey = "cpuUsage" | "memoryUsage" | "diskUsage" | "networkUsage";

/**
 * The four measures, in the order they are shown everywhere. The colours stay
 * apart on the dark cards for colour-blind readers too; keep them in this order.
 */
export const METRICS: { key: MetricKey; label: string; color: string; criticalAt: number }[] = [
  { key: "cpuUsage", label: "CPU", color: "#3987e5", criticalAt: CRITICAL_AT.cpu },
  { key: "memoryUsage", label: "Memory", color: "#199e70", criticalAt: CRITICAL_AT.memory },
  { key: "diskUsage", label: "Disk", color: "#c98500", criticalAt: CRITICAL_AT.disk },
  { key: "networkUsage", label: "Network", color: "#9085e9", criticalAt: CRITICAL_AT.network },
];

/**
 * One position on the chart: a single reading, or one step of a history with
 * averages as its values. Values are null for a step without readings.
 */
export type ChartPoint = {
  timestamp: string;
  peak?: Record<MetricKey, number>;
} & Record<MetricKey, number | null>;

/**
 * The history as chart points, from the first reading until now. Steps without
 * readings become empty points, so time a server was offline shows as a gap.
 */
export const historyPoints = (history: MetricHistory, now = Date.now()): ChartPoint[] => {
  const first = history.points[0];
  if (!first) return [];
  const step = history.stepSeconds * 1000;
  const byTime = new Map(history.points.map((p) => [new Date(p.timestamp).getTime(), p]));

  const points: ChartPoint[] = [];
  for (let time = new Date(first.timestamp).getTime(); time <= now; time += step) {
    const found = byTime.get(time);
    const timestamp = new Date(time).toISOString();
    points.push(
      found
        ? { timestamp, ...found.average, peak: found.peak }
        : { timestamp, cpuUsage: null, memoryUsage: null, diskUsage: null, networkUsage: null },
    );
  }
  // The step that has just begun may have no reading yet; that isn't a gap.
  if (points.at(-1)?.cpuUsage === null) points.pop();
  return points;
};
