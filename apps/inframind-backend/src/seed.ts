import { randomBytes } from "crypto";
import prisma from "./db";
import { hashPassword } from "./services/password";

/**
 * Seed script — populates the database with demo data
 * Run with: npm run seed
 */

async function main() {
  console.log("🌱 Seeding Inframind database...\n");

  // Bootstrap a SUPER_ADMIN (users are kept between seeds).
  const adminEmail = (
    process.env.SEED_ADMIN_EMAIL ?? "admin@inframind.local"
  ).toLowerCase();
  let admin = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (admin) {
    console.log(`  ✓ Admin ${adminEmail} already exists`);
  } else {
    const password =
      process.env.SEED_ADMIN_PASSWORD ?? randomBytes(12).toString("base64url");
    admin = await prisma.user.create({
      data: {
        email: adminEmail,
        name: "Admin",
        passwordHash: await hashPassword(password),
      },
    });
    console.log(`  ✓ Created ${adminEmail}`);
    if (!process.env.SEED_ADMIN_PASSWORD) {
      console.log(`    password: ${password}  (shown once — change it)`);
    }
  }

  // The demo data lives in the admin's first organisation, created (with the
  // admin as owner) if they have none. Only that organisation is reset:
  // other organisations in the same database are never touched.
  const membership =
    (await prisma.membership.findFirst({
      where: { userId: admin.id },
      orderBy: { createdAt: "asc" },
      include: { organization: true },
    })) ??
    (await prisma.membership.create({
      data: {
        user: { connect: { id: admin.id } },
        role: "SUPER_ADMIN",
        organization: { create: { name: "Inframind" } },
      },
      include: { organization: true },
    }));
  const organizationId = membership.organizationId;
  console.log(
    `  ✓ Using organisation "${membership.organization.name}" (${membership.role})`,
  );

  // Metrics and alerts go with their servers (onDelete: Cascade).
  await prisma.server.deleteMany({ where: { organizationId } });
  console.log("  ✓ Cleared its servers, metrics and alerts");

  // Create demo servers
  const servers = await Promise.all([
    prisma.server.create({
      data: {
        name: "web-prod-01",
        hostName: "10.0.1.10",
        status: "ONLINE",
        organizationId,
      },
    }),
    prisma.server.create({
      data: {
        name: "api-prod-01",
        hostName: "10.0.1.20",
        status: "ONLINE",
        organizationId,
      },
    }),
    prisma.server.create({
      data: {
        name: "db-primary",
        hostName: "10.0.2.10",
        status: "DEGRADED",
        organizationId,
      },
    }),
    prisma.server.create({
      data: {
        name: "cache-redis-01",
        hostName: "10.0.3.10",
        status: "ONLINE",
        organizationId,
      },
    }),
  ]);
  console.log(`  ✓ Created ${servers.length} servers`);

  // Generate 24 hours of metrics (one per hour per server)
  const now = new Date();
  let metricCount = 0;

  for (const server of servers) {
    for (let hour = 23; hour >= 0; hour--) {
      const timestamp = new Date(now.getTime() - hour * 60 * 60 * 1000);
      const timeOfDay = timestamp.getHours();

      // Simulate realistic usage patterns
      const baseLoad = server.name.includes("db")
        ? 55
        : server.name.includes("api")
          ? 40
          : server.name.includes("web")
            ? 35
            : 25;
      const peakMultiplier =
        timeOfDay >= 9 && timeOfDay <= 17
          ? 1.4
          : timeOfDay >= 18 && timeOfDay <= 22
            ? 1.2
            : 0.7;
      const jitter = () => (Math.random() - 0.5) * 15;

      // DB server spikes at hours 14-16 to create anomaly data
      const dbSpike =
        server.name.includes("db") && timeOfDay >= 14 && timeOfDay <= 16
          ? 25
          : 0;

      await prisma.metric.create({
        data: {
          serverId: server.id,
          timestamp,
          cpuUsage: Math.min(
            100,
            Math.max(5, baseLoad * peakMultiplier + jitter() + dbSpike),
          ),
          memoryUsage: Math.min(
            100,
            Math.max(
              10,
              (baseLoad + 15) * peakMultiplier + jitter() + dbSpike * 0.8,
            ),
          ),
          networkUsage: Math.min(
            100,
            Math.max(2, (baseLoad - 10) * peakMultiplier + jitter()),
          ),
          diskUsage: Math.min(
            100,
            Math.max(
              20,
              45 + (server.name.includes("db") ? 25 : 0) + jitter() * 0.3,
            ),
          ),
        },
      });
      metricCount++;
    }
  }
  console.log(
    `  ✓ Created ${metricCount} metric data points (24h × ${servers.length} servers)`,
  );

  // Create demo alerts
  const serverNamed = (part: string) => {
    const server = servers.find((s) => s.name.includes(part));
    if (!server) throw new Error(`The demo data has no "${part}" server`);
    return server;
  };
  const dbServer = serverNamed("db");
  const webServer = serverNamed("web");
  const apiServer = serverNamed("api");

  const alerts = await Promise.all([
    prisma.alert.create({
      data: {
        serverId: dbServer.id,
        type: "cpu",
        message:
          "🔴 Critical: CPU usage at 92.3% on db-primary. Immediate action recommended — consider scaling resources or investigating runaway processes.",
        severity: "CRITICAL",
        status: "OPEN",
      },
    }),
    prisma.alert.create({
      data: {
        serverId: dbServer.id,
        type: "memory",
        message:
          "🔴 Critical: Memory usage at 88.7% on db-primary. Risk of OOM kills. Review memory allocation.",
        severity: "CRITICAL",
        status: "OPEN",
      },
    }),
    prisma.alert.create({
      data: {
        serverId: dbServer.id,
        type: "anomaly",
        message:
          "🧠 AI Insight: 3 metrics elevated simultaneously on db-primary. This pattern suggests a resource contention issue — consider reviewing active workloads.",
        severity: "CRITICAL",
        status: "OPEN",
      },
    }),
    prisma.alert.create({
      data: {
        serverId: webServer.id,
        type: "cpu",
        message:
          "⚠️ Warning: CPU usage at 73.5% on web-prod-01. Monitor closely — may require attention if trend continues.",
        severity: "WARNING",
        status: "OPEN",
      },
    }),
    prisma.alert.create({
      data: {
        serverId: apiServer.id,
        type: "network",
        message:
          "⚠️ Warning: Unusual network traffic pattern detected on api-prod-01. Review recent deployment changes.",
        severity: "WARNING",
        status: "ACKNOWLEDGED",
      },
    }),
    prisma.alert.create({
      data: {
        serverId: webServer.id,
        type: "disk",
        message:
          "⚠️ Warning: Disk usage at 78.2% on web-prod-01. Consider cleaning old logs and temporary files.",
        severity: "WARNING",
        status: "OPEN",
      },
    }),
    prisma.alert.create({
      data: {
        serverId: apiServer.id,
        type: "cpu",
        message:
          "✅ Resolved: CPU spike on api-prod-01 has normalized after auto-scaling event.",
        severity: "INFO",
        status: "RESOLVED",
        resolvedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
      },
    }),
  ]);
  console.log(`  ✓ Created ${alerts.length} alerts`);

  console.log("\n✅ Seed complete!");
  console.log(
    `   ${servers.length} servers | ${metricCount} metrics | ${alerts.length} alerts\n`,
  );
}

main()
  .catch((e) => {
    console.error("❌ Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
