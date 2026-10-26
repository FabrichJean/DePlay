-- CreateTable
CREATE TABLE "WebhookDelivery" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "deliveryId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "ref" TEXT NOT NULL DEFAULT '',
    "commit" TEXT NOT NULL DEFAULT '',
    "outcome" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "NotificationPref" (
    "userId" TEXT NOT NULL PRIMARY KEY,
    "emailEnabled" BOOLEAN NOT NULL DEFAULT false,
    "email" TEXT NOT NULL DEFAULT '',
    "webhookEnabled" BOOLEAN NOT NULL DEFAULT false,
    "webhookUrl" TEXT NOT NULL DEFAULT '',
    "events" TEXT NOT NULL DEFAULT '[]',
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL,
    "projectId" TEXT NOT NULL DEFAULT '',
    "level" TEXT NOT NULL DEFAULT 'info',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "link" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "result" TEXT NOT NULL DEFAULT '',
    "sentAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "ProjectHealth" (
    "projectId" TEXT NOT NULL PRIMARY KEY,
    "state" TEXT NOT NULL DEFAULT 'unknown',
    "failures" INTEGER NOT NULL DEFAULT 0,
    "lastCheckAt" DATETIME,
    "lastStatus" INTEGER,
    "lastLatencyMs" INTEGER,
    "lastError" TEXT NOT NULL DEFAULT '',
    "downSince" DATETIME,
    "changedAt" DATETIME
);

-- CreateTable
CREATE TABLE "HealthHour" (
    "projectId" TEXT NOT NULL,
    "hour" BIGINT NOT NULL,
    "checks" INTEGER NOT NULL DEFAULT 0,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "totalMs" INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY ("projectId", "hour")
);

-- CreateTable
CREATE TABLE "CronJob" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "schedule" TEXT NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'POST',
    "path" TEXT NOT NULL,
    "timeoutSec" INTEGER NOT NULL DEFAULT 30,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "nextRunAt" DATETIME,
    "runRequested" BOOLEAN NOT NULL DEFAULT false,
    "lastRunAt" DATETIME,
    "lastStatus" TEXT NOT NULL DEFAULT '',
    "lastCode" INTEGER,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "CronRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "jobId" TEXT NOT NULL,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL,
    "httpStatus" INTEGER,
    "detail" TEXT NOT NULL DEFAULT '',
    "trigger" TEXT NOT NULL DEFAULT 'schedule'
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Project" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ownerId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "url" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL DEFAULT 'none',
    "status" TEXT NOT NULL DEFAULT 'building',
    "source" TEXT NOT NULL DEFAULT 'git',
    "repository" TEXT NOT NULL DEFAULT '',
    "branch" TEXT NOT NULL DEFAULT 'main',
    "preset" TEXT NOT NULL DEFAULT 'nuxt',
    "rootDirectory" TEXT NOT NULL DEFAULT './',
    "installCommand" TEXT NOT NULL DEFAULT '',
    "buildCommand" TEXT NOT NULL DEFAULT '',
    "outputDirectory" TEXT NOT NULL DEFAULT '.',
    "fileCount" INTEGER NOT NULL DEFAULT 0,
    "deployments" INTEGER NOT NULL DEFAULT 0,
    "requests" TEXT NOT NULL DEFAULT '0',
    "errorRate" TEXT NOT NULL DEFAULT '0%',
    "sparkline" TEXT NOT NULL DEFAULT '',
    "sourceBytes" INTEGER NOT NULL DEFAULT 0,
    "outputBytes" INTEGER NOT NULL DEFAULT 0,
    "thumbnailAt" DATETIME,
    "envVars" TEXT NOT NULL DEFAULT '[]',
    "type" TEXT NOT NULL DEFAULT 'website',
    "port" INTEGER,
    "runtime" TEXT NOT NULL DEFAULT 'node',
    "startCommand" TEXT NOT NULL DEFAULT '',
    "suspendedAt" DATETIME,
    "suspendedReason" TEXT NOT NULL DEFAULT '',
    "suspendedBy" TEXT NOT NULL DEFAULT '',
    "autoDeploy" BOOLEAN NOT NULL DEFAULT false,
    "webhookSecret" TEXT NOT NULL DEFAULT '',
    "cronSecret" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Project" ("branch", "buildCommand", "createdAt", "deployments", "description", "envVars", "errorRate", "fileCount", "id", "installCommand", "kind", "name", "outputBytes", "outputDirectory", "ownerId", "port", "preset", "repository", "requests", "rootDirectory", "runtime", "source", "sourceBytes", "sparkline", "startCommand", "status", "suspendedAt", "suspendedBy", "suspendedReason", "thumbnailAt", "type", "updatedAt", "url") SELECT "branch", "buildCommand", "createdAt", "deployments", "description", "envVars", "errorRate", "fileCount", "id", "installCommand", "kind", "name", "outputBytes", "outputDirectory", "ownerId", "port", "preset", "repository", "requests", "rootDirectory", "runtime", "source", "sourceBytes", "sparkline", "startCommand", "status", "suspendedAt", "suspendedBy", "suspendedReason", "thumbnailAt", "type", "updatedAt", "url" FROM "Project";
DROP TABLE "Project";
ALTER TABLE "new_Project" RENAME TO "Project";
CREATE UNIQUE INDEX "Project_name_key" ON "Project"("name");
CREATE INDEX "Project_ownerId_idx" ON "Project"("ownerId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "WebhookDelivery_deliveryId_key" ON "WebhookDelivery"("deliveryId");

-- CreateIndex
CREATE INDEX "WebhookDelivery_projectId_createdAt_idx" ON "WebhookDelivery"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_status_nextAttemptAt_idx" ON "Notification"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "CronJob_projectId_idx" ON "CronJob"("projectId");

-- CreateIndex
CREATE INDEX "CronJob_enabled_nextRunAt_idx" ON "CronJob"("enabled", "nextRunAt");

-- CreateIndex
CREATE INDEX "CronRun_jobId_startedAt_idx" ON "CronRun"("jobId", "startedAt");
