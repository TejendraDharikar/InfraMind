import prisma from "../db";

/** Rows per statement, so a big clean-up never locks the table for long. */
const BATCH = 5000;

const FIRST_RUN_MS = 5 * 60 * 1000;
const EVERY_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes readings older than `days` for good, and returns how many. Every
 * server keeps its newest reading, however old, so the server list still shows
 * its last known usage. Alerts are not touched.
 *
 * Goes by the database's clock: a wrong clock on the computer running this
 * must not delete recent readings.
 */
export const deleteOldMetrics = async (days: number) => {
  if (!Number.isInteger(days) || days < 1) return 0;
  let deleted = 0;
  for (;;) {
    const count = await prisma.$executeRaw`
      DELETE FROM "Metric" WHERE id IN (
        SELECT old.id FROM "Metric" AS old
        WHERE old."timestamp" < (now() AT TIME ZONE 'UTC') - ${days}::int * interval '1 day'
          AND EXISTS (
            SELECT 1 FROM "Metric" AS newer
            WHERE newer."serverId" = old."serverId"
              AND newer."timestamp" > old."timestamp"
          )
        LIMIT ${BATCH}::int
      )`;
    deleted += count;
    if (count < BATCH) return deleted;
  }
};

/**
 * Cleans up once a day, and first a few minutes after starting: a free
 * instance that sleeps when idle may never run for a whole day.
 */
export const startMetricCleanup = (days: number) => {
  if (days === 0) return;
  const clean = () => {
    deleteOldMetrics(days)
      .then((deleted) => {
        if (deleted > 0) {
          console.log(`Deleted ${deleted} readings older than ${days} days`);
        }
      })
      .catch((e: Error) => console.error("Clean-up failed:", e.message));
  };
  setTimeout(clean, FIRST_RUN_MS).unref();
  setInterval(clean, EVERY_MS).unref();
};
