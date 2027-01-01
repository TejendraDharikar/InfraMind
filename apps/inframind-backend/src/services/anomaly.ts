/**
 * Anomaly Detection Service
 *
 * Threshold-based anomaly detection for server metrics. Each server can have
 * its own limits; the defaults are in the contract (DEFAULT_ALERT_LIMITS).
 * Analyzes incoming metrics and generates alert suggestions
 * when values exceed defined thresholds.
 * What is unusual for one server, below its limits, is in baseline.ts.
 */

import type { Severity } from "@prisma/client";
import { DEFAULT_ALERT_LIMITS, type TAlertLimits } from "@inframind/contract";

export interface AnomalyAlert {
  type: string;
  message: string;
  severity: Severity;
}

interface MetricInput {
  cpuUsage: number;
  memoryUsage: number;
  networkUsage: number;
  diskUsage: number;
  serverName?: string;
}

type LimitedMetric = keyof TAlertLimits;

const RULES: {
  type: LimitedMetric;
  metric: `${LimitedMetric}Usage`;
  label: string;
}[] = [
  { type: "cpu", metric: "cpuUsage", label: "CPU usage" },
  { type: "memory", metric: "memoryUsage", label: "Memory usage" },
  { type: "network", metric: "networkUsage", label: "Network usage" },
  { type: "disk", metric: "diskUsage", label: "Disk usage" },
];

/**
 * Analyze a set of metrics and return any anomaly alerts. A metric whose limit
 * is null is not looked at.
 */
export function analyzeMetrics(
  metrics: MetricInput,
  limits: TAlertLimits = DEFAULT_ALERT_LIMITS,
): AnomalyAlert[] {
  const alerts: AnomalyAlert[] = [];
  const serverLabel = metrics.serverName || "Server";

  for (const rule of RULES) {
    const limit = limits[rule.type];
    if (!limit) continue;
    const value = metrics[rule.metric];

    if (value >= limit.critical) {
      alerts.push({
        type: rule.type,
        message: `🔴 Critical: ${rule.label} at ${value.toFixed(1)}% on ${serverLabel}. Immediate action recommended — consider scaling resources or investigating runaway processes.`,
        severity: "CRITICAL",
      });
    } else if (value >= limit.warning) {
      alerts.push({
        type: rule.type,
        message: `⚠️ Warning: ${rule.label} at ${value.toFixed(1)}% on ${serverLabel}. Monitor closely — may require attention if trend continues.`,
        severity: "WARNING",
      });
    }
  }

  // Compound anomaly: multiple metrics elevated simultaneously
  // (each raised exactly one alert above)
  const elevatedCount = alerts.length;

  if (elevatedCount >= 3) {
    alerts.push({
      type: "anomaly",
      message: `🧠 AI Insight: ${elevatedCount} metrics elevated simultaneously on ${serverLabel}. This pattern suggests a resource contention issue — consider reviewing active workloads or scaling the instance.`,
      severity: "CRITICAL",
    });
  }

  return alerts;
}

/**
 * Get AI-style recommendation based on metric type and severity.
 */
export function getRecommendation(type: string, severity: Severity): string {
  const recommendations: Record<string, Partial<Record<Severity, string>>> = {
    cpu: {
      WARNING:
        "Consider identifying CPU-intensive processes with `top` or `htop`. If sustained, evaluate horizontal scaling.",
      CRITICAL:
        "Immediate action needed: Check for runaway processes, consider emergency scaling, or enable auto-scaling policies.",
    },
    memory: {
      WARNING:
        "Review memory allocation. Check for memory leaks using profiling tools. Consider increasing swap or RAM.",
      CRITICAL:
        "Risk of OOM kills. Restart memory-intensive services, increase instance memory, or enable memory limits.",
    },
    network: {
      WARNING:
        "Monitor bandwidth patterns. Check for unexpected traffic spikes or potential DDoS activity.",
      CRITICAL:
        "Network saturation detected. Enable rate limiting, check for DDoS, or upgrade network capacity.",
    },
    disk: {
      WARNING:
        "Clean up old logs, temporary files, and unused data. Consider expanding storage volume.",
      CRITICAL:
        "Disk nearly full. Immediately free space by clearing logs/temp files. Expand volume ASAP to avoid service disruption.",
    },
  };

  return (
    recommendations[type]?.[severity] ||
    "Monitor the situation and take action if metrics continue to deteriorate."
  );
}
