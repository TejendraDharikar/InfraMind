"use client";

import { useMemo } from "react";
import { Line } from "react-chartjs-2";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  ChartOptions
} from "chart.js";
import { METRICS, type ChartPoint } from "../lib/metrics";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
);

interface MetricsChartProps {
  data: ChartPoint[];
  isLoading?: boolean;
  title?: string;
  /** What the points are, shown in the corner. Defaults to "Latest n readings". */
  caption?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** The time of day, with the date once the points span more than a day. */
const axisLabel = (time: Date, withDate: boolean) => {
  const clock = time.toLocaleTimeString([], { hour12: false, hour: "2-digit", minute: "2-digit" });
  return withDate
    ? `${time.toLocaleDateString([], { month: "short", day: "numeric" })} ${clock}`
    : clock;
};

export default function MetricsChart({
  data,
  isLoading,
  title = "Resource Utilization",
  caption = `Latest ${data.length} readings`,
}: MetricsChartProps) {
  const points = useMemo(
    () => [...data].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()),
    [data],
  );

  const chartData = useMemo(() => {
    const first = points[0];
    const last = points.at(-1);
    if (!first || !last) return null;
    const withDate = new Date(last.timestamp).getTime() - new Date(first.timestamp).getTime() > DAY_MS;

    return {
      labels: points.map((point) => axisLabel(new Date(point.timestamp), withDate)),
      datasets: METRICS.map(({ key, label, color }) => ({
        label,
        data: points.map((point) => point[key]),
        borderColor: color,
        backgroundColor: color,
        borderWidth: 2,
        // A reading with a gap on both sides has no line, so it needs a dot.
        pointRadius: points.map((point, i) =>
          point[key] !== null && (points[i - 1]?.[key] ?? null) === null && (points[i + 1]?.[key] ?? null) === null
            ? 4
            : 0,
        ),
        pointHoverRadius: 5,
        pointHitRadius: 12,
        spanGaps: false,
      })),
    };
  }, [points]);

  const options: ChartOptions<"line"> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: "index",
      intersect: false,
    },
    plugins: {
      legend: {
        position: "top",
        labels: {
          color: "#94a3b8", // slate-400
          usePointStyle: true,
          pointStyle: "line",
          padding: 20,
          font: { family: "var(--font-inter)", size: 12 }
        },
      },
      tooltip: {
        backgroundColor: "rgba(15, 23, 42, 0.9)", // navy-900
        titleColor: "#f8fafc",
        bodyColor: "#cbd5e1",
        borderColor: "rgba(255,255,255,0.1)",
        borderWidth: 1,
        padding: 12,
        boxPadding: 6,
        usePointStyle: true,
        callbacks: {
          labelPointStyle: () => ({ pointStyle: "line", rotation: 0 }),
          label: ({ dataIndex, datasetIndex, parsed }) => {
            const metric = METRICS[datasetIndex];
            const peak = metric && points[dataIndex]?.peak?.[metric.key];
            const value = `${metric?.label}: ${(parsed.y ?? 0).toFixed(1)}%`;
            return peak === undefined ? value : `${value} (peak ${peak.toFixed(1)}%)`;
          },
        },
        titleFont: { family: "var(--font-inter)", size: 13 },
        bodyFont: { family: "var(--font-inter)", size: 12 },
      },
    },
    scales: {
      x: {
        grid: { color: "rgba(255, 255, 255, 0.05)", drawTicks: false },
        ticks: { color: "#64748b", font: { family: "var(--font-inter)", size: 11 }, maxTicksLimit: 8 },
        border: { display: false }
      },
      y: {
        beginAtZero: true,
        max: 100,
        grid: { color: "rgba(255, 255, 255, 0.05)", drawTicks: false },
        ticks: { color: "#64748b", font: { family: "var(--font-inter)", size: 11 }, stepSize: 25 },
        border: { display: false }
      },
    },
  };

  if (isLoading) {
    return (
      <div className="glass-card p-4 sm:p-6 h-[340px] sm:h-[400px] flex flex-col">
        <h3 className="text-lg font-semibold text-slate-100 mb-6 flex items-center gap-2">
          <span className="text-electric-blue">📈</span> {title}
        </h3>
        <div className="flex-1 animate-pulse bg-white/5 rounded-lg border border-white/5"></div>
      </div>
    );
  }

  return (
    <div className="glass-card p-4 sm:p-6 h-[340px] sm:h-[400px] flex flex-col">
      <div className="flex justify-between items-center gap-3 mb-4 sm:mb-6">
        <h3 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
          <span className="text-electric-blue">📈</span> {title}
        </h3>
        <span className="shrink-0 text-xs text-slate-500">
          {caption}
        </span>
      </div>
      
      <div className="flex-1 relative w-full">
        {chartData ? (
          <Line data={chartData} options={options} />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-slate-500">
            No metric data available
          </div>
        )}
      </div>
    </div>
  );
}
