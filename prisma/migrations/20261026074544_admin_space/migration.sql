-- CreateTable
CREATE TABLE "Account" (
    "userId" TEXT NOT NULL PRIMARY KEY,
    "suspendedAt" DATETIME,
    "suspendedReason" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "shellDisabled" BOOLEAN NOT NULL DEFAULT false,
    "linksDisabled" BOOLEAN NOT NULL DEFAULT false,
    "storageQuotaMb" INTEGER,
    "maxWebServices" INTEGER,
    "maxShellProjects" INTEGER,
    "maxBuckets" INTEGER,
    "maxBuilds" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL DEFAULT '',
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL DEFAULT '',
    "targetId" TEXT NOT NULL DEFAULT '',
    "targetName" TEXT NOT NULL DEFAULT '',
    "details" TEXT NOT NULL DEFAULT '{}',
    "ip" TEXT NOT NULL DEFAULT '',
    "prevHash" TEXT NOT NULL DEFAULT '',
    "hash" TEXT NOT NULL DEFAULT ''
);

-- CreateTable
CREATE TABLE "PlatformSetting" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL DEFAULT '{}',
    "updatedAt" DATETIME NOT NULL,
    "updatedBy" TEXT NOT NULL DEFAULT ''
);

-- CreateTable
CREATE TABLE "RuntimeSnapshot" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "data" TEXT NOT NULL DEFAULT '{}',
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "ControlCommand" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "target" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "args" TEXT NOT NULL DEFAULT '{}',
    "requestedBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "doneAt" DATETIME,
    "ok" BOOLEAN,
    "result" TEXT NOT NULL DEFAULT ''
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
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Project" ("branch", "buildCommand", "createdAt", "deployments", "description", "envVars", "errorRate", "fileCount", "id", "installCommand", "kind", "name", "outputBytes", "outputDirectory", "ownerId", "port", "preset", "repository", "requests", "rootDirectory", "runtime", "source", "sourceBytes", "sparkline", "startCommand", "status", "thumbnailAt", "type", "updatedAt", "url") SELECT "branch", "buildCommand", "createdAt", "deployments", "description", "envVars", "errorRate", "fileCount", "id", "installCommand", "kind", "name", "outputBytes", "outputDirectory", "ownerId", "port", "preset", "repository", "requests", "rootDirectory", "runtime", "source", "sourceBytes", "sparkline", "startCommand", "status", "thumbnailAt", "type", "updatedAt", "url" FROM "Project";
DROP TABLE "Project";
ALTER TABLE "new_Project" RENAME TO "Project";
CREATE UNIQUE INDEX "Project_name_key" ON "Project"("name");
CREATE INDEX "Project_ownerId_idx" ON "Project"("ownerId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_actorId_idx" ON "AuditLog"("actorId");

-- CreateIndex
CREATE INDEX "AuditLog_action_idx" ON "AuditLog"("action");

-- CreateIndex
CREATE INDEX "AuditLog_targetType_targetId_idx" ON "AuditLog"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "ControlCommand_target_doneAt_idx" ON "ControlCommand"("target", "doneAt");
