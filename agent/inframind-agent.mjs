#!/usr/bin/env node
/**
 * Inframind agent: reports this machine's CPU, memory, disk and network usage
 * to an Inframind backend. No dependencies; needs Node.js 18.15 or newer.
 *
 *   INFRAMIND_AGENT_KEY=imk_…  INFRAMIND_URL=http://localhost:5000 \
 *     node agent/inframind-agent.mjs
 *
 * A backend also serves this file at /agent.mjs, and at /install.sh a script
 * that installs it as a systemd service.
 *
 * Flags:
 *   --once     send one reading and exit (status 1 if it wasn't accepted)
 *   --dry-run  print readings instead of sending them (no key needed)
 *
 * Environment:
 *   INFRAMIND_AGENT_KEY  the server's agent key (Servers page → Connect agent)
 *   INFRAMIND_URL        backend URL                      default http://localhost:5000
 *   INFRAMIND_INTERVAL   seconds between readings         default 15
 *   INFRAMIND_DISK_PATH  filesystem to measure            default /
 *   INFRAMIND_NET_MBPS   link capacity for network usage  default: detected, else 1000
 *
 * Network usage is measured on Linux only (from /proc/net/dev) and is reported
 * as 0 elsewhere.
 */
import os from 'node:os';
import fs from 'node:fs';

const args = new Set(process.argv.slice(2));
const once = args.has('--once');
const dryRun = args.has('--dry-run');

const config = {
  key: process.env.INFRAMIND_AGENT_KEY ?? '',
  url: (process.env.INFRAMIND_URL ?? 'http://localhost:5000').replace(/\/+$/, ''),
  intervalSeconds: Math.max(1, Number(process.env.INFRAMIND_INTERVAL) || 15),
  diskPath: process.env.INFRAMIND_DISK_PATH ?? '/',
  netMbps: Number(process.env.INFRAMIND_NET_MBPS) || null,
};

if (!dryRun && !config.key.startsWith('imk_')) {
  console.error(
    'INFRAMIND_AGENT_KEY is missing or invalid. Create a key on the Servers page ' +
      '(Connect agent), or use --dry-run to only print readings.',
  );
  process.exit(1);
}

const percent = (part, whole) =>
  whole > 0 ? Math.round(Math.min(100, Math.max(0, (part / whole) * 100)) * 10) / 10 : 0;

const readText = (path) => {
  try {
    return fs.readFileSync(path, 'utf8');
  } catch {
    return null;
  }
};

// ---------------------------------------------------------------- CPU

const cpuTimes = () =>
  os.cpus().reduce(
    (acc, cpu) => {
      const t = cpu.times;
      acc.idle += t.idle;
      acc.total += t.user + t.nice + t.sys + t.idle + t.irq;
      return acc;
    },
    { idle: 0, total: 0 },
  );

// ---------------------------------------------------------------- memory

const memoryUsage = () => {
  // MemAvailable counts reclaimable cache, unlike os.freemem() on Linux.
  const meminfo = readText('/proc/meminfo');
  const field = (name) => {
    const match = meminfo && new RegExp(`^${name}:\\s+(\\d+)`, 'm').exec(meminfo);
    return match ? Number(match[1]) : null;
  };
  const total = field('MemTotal');
  const available = field('MemAvailable');
  if (total && available !== null) return percent(total - available, total);
  return percent(os.totalmem() - os.freemem(), os.totalmem());
};

// ---------------------------------------------------------------- disk

const diskUsage = () => {
  // Same formula as `df`: space reserved for root doesn't count as free.
  const s = fs.statfsSync(config.diskPath);
  const used = s.blocks - s.bfree;
  return percent(used, used + s.bavail);
};

// ---------------------------------------------------------------- network

const physicalInterfaces = () => {
  const dev = readText('/proc/net/dev');
  if (!dev) return null;
  return dev
    .split('\n')
    .slice(2)
    .map((line) => line.trim().split(/[:\s]+/))
    .filter(([name]) => name && name !== 'lo')
    .map(([name, rx, , , , , , , , tx]) => ({ name, rx: Number(rx), tx: Number(tx) }));
};

const netCounters = () => {
  const ifaces = physicalInterfaces();
  if (!ifaces) return null;
  return ifaces.reduce((acc, i) => ({ rx: acc.rx + i.rx, tx: acc.tx + i.tx }), { rx: 0, tx: 0 });
};

/** Link capacity in bits per second: configured, else the sum of link speeds. */
const linkCapacity = () => {
  if (config.netMbps) return config.netMbps * 1e6;
  const speeds = (physicalInterfaces() ?? [])
    .map((i) => Number(readText(`/sys/class/net/${i.name}/speed`)))
    .filter((mbps) => mbps > 0); // -1 or missing for Wi-Fi and virtual links
  const mbps = speeds.reduce((a, b) => a + b, 0) || 1000;
  return mbps * 1e6;
};

// ---------------------------------------------------------------- sampling

const snapshot = () => ({ at: Date.now(), cpu: cpuTimes(), net: netCounters() });

/** Readings over the period between two snapshots. */
const readings = (before, after) => {
  const seconds = Math.max((after.at - before.at) / 1000, 0.001);
  const busy = after.cpu.total - before.cpu.total - (after.cpu.idle - before.cpu.idle);

  let networkUsage = 0;
  if (before.net && after.net) {
    // Full duplex: the busier direction is what fills the link.
    const bytes = Math.max(after.net.rx - before.net.rx, after.net.tx - before.net.tx);
    networkUsage = percent((bytes * 8) / seconds, linkCapacity());
  }

  return {
    cpuUsage: percent(busy, after.cpu.total - before.cpu.total),
    memoryUsage: memoryUsage(),
    networkUsage,
    diskUsage: diskUsage(),
  };
};

// ---------------------------------------------------------------- sending

const send = async (reading) => {
  const res = await fetch(`${config.url}/api/agent/metrics`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.key}`,
    },
    body: JSON.stringify(reading),
    signal: AbortSignal.timeout(10_000),
  });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) {
    console.error('The backend rejected the agent key: it was revoked or replaced. Stopping.');
    process.exit(78); // EX_CONFIG: tells the systemd service not to retry
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${body.error ?? res.statusText}`);
  return body.data;
};

const format = (r) =>
  `cpu ${r.cpuUsage}%  mem ${r.memoryUsage}%  disk ${r.diskUsage}%  net ${r.networkUsage}%`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const tick = async (before, after) => {
  const reading = readings(before, after);
  const stamp = new Date().toISOString();
  if (dryRun) {
    console.log(`${stamp}  ${format(reading)}  (dry run)`);
    return;
  }
  try {
    const data = await send(reading);
    const alerts = data?.alerts?.length ? `  → ${data.alerts.length} alert(s)` : '';
    console.log(`${stamp}  ${format(reading)}${alerts}`);
  } catch (err) {
    // Keep going: the server will be marked OFFLINE if this lasts.
    console.error(`${stamp}  send failed: ${err.message}`);
    if (once) process.exitCode = 1;
  }
};

let running = true;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    running = false;
    process.exit(0);
  });
}

console.log(
  dryRun
    ? `Inframind agent (dry run), every ${config.intervalSeconds}s`
    : `Inframind agent → ${config.url}, every ${config.intervalSeconds}s`,
);

let previous = snapshot();
// The first reading covers a short window so it arrives quickly.
await sleep(once ? 1000 : Math.min(config.intervalSeconds, 2) * 1000);
while (running) {
  const current = snapshot();
  await tick(previous, current);
  if (once) break;
  previous = current;
  await sleep(config.intervalSeconds * 1000);
}
