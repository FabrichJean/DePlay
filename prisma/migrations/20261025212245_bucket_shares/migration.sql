-- CreateTable
CREATE TABLE "BucketShare" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "token" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "expiresAt" DATETIME,
    "downloads" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "BucketShare_token_key" ON "BucketShare"("token");

-- CreateIndex
CREATE INDEX "BucketShare_projectId_idx" ON "BucketShare"("projectId");
