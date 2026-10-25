-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_ShellTicket" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tokenHash" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "cloneToken" TEXT,
    "gitPush" BOOLEAN NOT NULL DEFAULT false,
    "projectEnv" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" DATETIME NOT NULL,
    "usedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_ShellTicket" ("cloneToken", "createdAt", "expiresAt", "gitPush", "id", "ownerId", "projectId", "tokenHash", "usedAt") SELECT "cloneToken", "createdAt", "expiresAt", "gitPush", "id", "ownerId", "projectId", "tokenHash", "usedAt" FROM "ShellTicket";
DROP TABLE "ShellTicket";
ALTER TABLE "new_ShellTicket" RENAME TO "ShellTicket";
CREATE UNIQUE INDEX "ShellTicket_tokenHash_key" ON "ShellTicket"("tokenHash");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
