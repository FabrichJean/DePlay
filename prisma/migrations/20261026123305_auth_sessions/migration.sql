-- CreateTable
CREATE TABLE "AuthSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "startedAt" DATETIME NOT NULL,
    "firstSeenAt" DATETIME NOT NULL,
    "lastSeenAt" DATETIME NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "endedAt" DATETIME,
    "ip" TEXT NOT NULL DEFAULT '',
    "browser" TEXT NOT NULL DEFAULT '',
    "device" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL DEFAULT '',
    "country" TEXT NOT NULL DEFAULT '',
    "checkedAt" DATETIME
);

-- CreateIndex
CREATE INDEX "AuthSession_userId_startedAt_idx" ON "AuthSession"("userId", "startedAt");

-- CreateIndex
CREATE INDEX "AuthSession_status_checkedAt_idx" ON "AuthSession"("status", "checkedAt");

-- CreateIndex
CREATE INDEX "AuthSession_startedAt_idx" ON "AuthSession"("startedAt");

-- CreateIndex
CREATE INDEX "AuthSession_endedAt_idx" ON "AuthSession"("endedAt");
