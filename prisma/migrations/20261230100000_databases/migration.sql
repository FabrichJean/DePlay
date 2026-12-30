-- CreateTable
CREATE TABLE "Database" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'creating',
    "error" TEXT NOT NULL DEFAULT '',
    "password" TEXT NOT NULL DEFAULT '',
    "rootPassword" TEXT NOT NULL DEFAULT '',
    "requested" TEXT NOT NULL DEFAULT '',
    "sizeBytes" INTEGER NOT NULL DEFAULT 0,
    "overLimit" BOOLEAN NOT NULL DEFAULT false,
    "initializedAt" DATETIME,
    "lastBackupAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "Database_projectId_key" ON "Database"("projectId");

-- CreateIndex
CREATE INDEX "Database_ownerId_idx" ON "Database"("ownerId");

