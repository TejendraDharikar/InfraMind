-- CreateIndex
CREATE INDEX "Metric_serverId_timestamp_idx" ON "Metric"("serverId", "timestamp");

-- DropIndex: the new index covers lookups by "serverId" alone
DROP INDEX "Metric_serverId_idx";
