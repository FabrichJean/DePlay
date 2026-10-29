-- CreateTable
CREATE TABLE "AppRelease" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "platform" TEXT NOT NULL DEFAULT 'android',
    "versionName" TEXT NOT NULL,
    "versionCode" INTEGER NOT NULL DEFAULT 0,
    "file" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "published" BOOLEAN NOT NULL DEFAULT false,
    "uploadedBy" TEXT NOT NULL DEFAULT '',
    "uploadedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" DATETIME
);

-- CreateTable
CREATE TABLE "AppLink" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "releaseId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL DEFAULT '',
    "ip" TEXT NOT NULL DEFAULT '',
    "agent" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL,
    "downloads" INTEGER NOT NULL DEFAULT 0,
    "firstDownloadAt" DATETIME,
    "lastDownloadAt" DATETIME,
    "completedAt" DATETIME,
    "revokedAt" DATETIME,
    "revokedBy" TEXT NOT NULL DEFAULT ''
);

-- CreateIndex
CREATE INDEX "AppRelease_platform_published_idx" ON "AppRelease"("platform", "published");

-- CreateIndex
CREATE UNIQUE INDEX "AppLink_tokenHash_key" ON "AppLink"("tokenHash");

-- CreateIndex
CREATE INDEX "AppLink_createdAt_idx" ON "AppLink"("createdAt");

-- CreateIndex
CREATE INDEX "AppLink_releaseId_idx" ON "AppLink"("releaseId");

-- CreateIndex
CREATE INDEX "AppLink_userId_idx" ON "AppLink"("userId");

-- CreateIndex
CREATE INDEX "AppLink_sessionId_idx" ON "AppLink"("sessionId");

