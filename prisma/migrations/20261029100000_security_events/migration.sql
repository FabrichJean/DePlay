-- CreateTable
CREATE TABLE "SecurityEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "source" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "subject" TEXT NOT NULL DEFAULT '',
    "fingerprint" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "count" INTEGER NOT NULL DEFAULT 1,
    "firstSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "data" TEXT NOT NULL DEFAULT '{}',
    "notifiedAt" DATETIME,
    "handledBy" TEXT NOT NULL DEFAULT '',
    "handledAt" DATETIME,
    "note" TEXT NOT NULL DEFAULT ''
);

-- CreateIndex
CREATE UNIQUE INDEX "SecurityEvent_fingerprint_key" ON "SecurityEvent"("fingerprint");

-- CreateIndex
CREATE INDEX "SecurityEvent_status_severity_lastSeenAt_idx" ON "SecurityEvent"("status", "severity", "lastSeenAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_kind_lastSeenAt_idx" ON "SecurityEvent"("kind", "lastSeenAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_source_lastSeenAt_idx" ON "SecurityEvent"("source", "lastSeenAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_subject_idx" ON "SecurityEvent"("subject");

