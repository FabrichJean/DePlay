-- CreateTable
CREATE TABLE "SentinelEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "source" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "subject" TEXT NOT NULL DEFAULT '',
    "fingerprint" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "count" INTEGER NOT NULL DEFAULT 1,
    "firstSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "data" TEXT NOT NULL DEFAULT '{}',
    "handledBy" TEXT NOT NULL DEFAULT '',
    "handledAt" DATETIME,
    "note" TEXT NOT NULL DEFAULT ''
);

-- CreateTable
CREATE TABLE "HoneypotSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "ip" TEXT NOT NULL,
    "clientBanner" TEXT NOT NULL DEFAULT '',
    "user" TEXT NOT NULL DEFAULT '',
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" DATETIME,
    "commandCount" INTEGER NOT NULL DEFAULT 0,
    "authTries" INTEGER NOT NULL DEFAULT 0,
    "passwords" TEXT NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'active'
);

-- CreateTable
CREATE TABLE "HoneypotCommand" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "index" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "command" TEXT NOT NULL,
    "response" TEXT NOT NULL DEFAULT '',
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HoneypotCommand_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "HoneypotSession" ("sessionId") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "IgnoreRule" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "kind" TEXT NOT NULL,
    "subject" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT NOT NULL DEFAULT ''
);

-- CreateTable
CREATE TABLE "AdminAction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "by" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT ''
);

-- CreateTable
CREATE TABLE "PostureSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ok" INTEGER NOT NULL,
    "warn" INTEGER NOT NULL,
    "fail" INTEGER NOT NULL,
    "failing" TEXT NOT NULL DEFAULT '[]'
);

-- CreateTable
CREATE TABLE "IngestState" (
    "path" TEXT NOT NULL PRIMARY KEY,
    "ino" INTEGER NOT NULL DEFAULT 0,
    "pos" INTEGER NOT NULL DEFAULT 0,
    "carry" TEXT NOT NULL DEFAULT ''
);

-- CreateIndex
CREATE UNIQUE INDEX "SentinelEvent_fingerprint_key" ON "SentinelEvent"("fingerprint");

-- CreateIndex
CREATE INDEX "SentinelEvent_status_severity_lastSeenAt_idx" ON "SentinelEvent"("status", "severity", "lastSeenAt");

-- CreateIndex
CREATE INDEX "SentinelEvent_source_idx" ON "SentinelEvent"("source");

-- CreateIndex
CREATE INDEX "SentinelEvent_subject_idx" ON "SentinelEvent"("subject");

-- CreateIndex
CREATE UNIQUE INDEX "HoneypotSession_sessionId_key" ON "HoneypotSession"("sessionId");

-- CreateIndex
CREATE INDEX "HoneypotSession_ip_idx" ON "HoneypotSession"("ip");

-- CreateIndex
CREATE INDEX "HoneypotSession_startedAt_idx" ON "HoneypotSession"("startedAt");

-- CreateIndex
CREATE INDEX "HoneypotCommand_sessionId_index_idx" ON "HoneypotCommand"("sessionId", "index");

-- CreateIndex
CREATE INDEX "IgnoreRule_kind_subject_idx" ON "IgnoreRule"("kind", "subject");

-- CreateIndex
CREATE INDEX "AdminAction_at_idx" ON "AdminAction"("at");

-- CreateIndex
CREATE INDEX "PostureSnapshot_at_idx" ON "PostureSnapshot"("at");
