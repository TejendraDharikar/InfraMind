-- Multi-organisation support.
--
-- Everything that existed before this migration belongs to one organisation,
-- "Inframind" (id org_default), created only when there is data to move.
-- Each user becomes a member of it with the role they had, so nobody loses
-- access. Columns are added nullable, filled, then made NOT NULL.

-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Membership" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'MEMBER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);

-- The organisation that takes over existing data
INSERT INTO "Organization" ("id", "name")
SELECT 'org_default', 'Inframind'
WHERE EXISTS (SELECT 1 FROM "User")
   OR EXISTS (SELECT 1 FROM "Server")
   OR EXISTS (SELECT 1 FROM "Project")
   OR EXISTS (SELECT 1 FROM "Webhook")
   OR EXISTS (SELECT 1 FROM "Subscription");

-- Every existing user keeps their role, now as a membership
INSERT INTO "Membership" ("id", "userId", "organizationId", "role", "createdAt")
SELECT 'mbr_' || "id", "id", 'org_default', "role", "createdAt" FROM "User";

-- Scope existing rows to that organisation
ALTER TABLE "Server" ADD COLUMN "organizationId" TEXT;
UPDATE "Server" SET "organizationId" = 'org_default';
ALTER TABLE "Server" ALTER COLUMN "organizationId" SET NOT NULL;

ALTER TABLE "Project" ADD COLUMN "organizationId" TEXT;
UPDATE "Project" SET "organizationId" = 'org_default';
ALTER TABLE "Project" ALTER COLUMN "organizationId" SET NOT NULL;

ALTER TABLE "Webhook" ADD COLUMN "organizationId" TEXT;
UPDATE "Webhook" SET "organizationId" = 'org_default';
ALTER TABLE "Webhook" ALTER COLUMN "organizationId" SET NOT NULL;

-- Subscriptions are billed to an organisation, not a user
ALTER TABLE "Subscription" DROP CONSTRAINT "Subscription_userId_fkey";
ALTER TABLE "Subscription" ADD COLUMN "organizationId" TEXT;
UPDATE "Subscription" SET "organizationId" = 'org_default';
ALTER TABLE "Subscription" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Subscription" DROP COLUMN "userId";

-- Roles now live on memberships
ALTER TABLE "User" DROP COLUMN "role";

-- CreateIndex
CREATE INDEX "Membership_organizationId_idx" ON "Membership"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_userId_organizationId_key" ON "Membership"("userId", "organizationId");

-- CreateIndex
CREATE INDEX "Project_organizationId_idx" ON "Project"("organizationId");

-- CreateIndex
CREATE INDEX "Server_organizationId_idx" ON "Server"("organizationId");

-- CreateIndex
CREATE INDEX "Webhook_organizationId_idx" ON "Webhook"("organizationId");

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Server" ADD CONSTRAINT "Server_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Webhook" ADD CONSTRAINT "Webhook_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
