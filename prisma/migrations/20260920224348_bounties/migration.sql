-- CreateTable
CREATE TABLE "Bounty" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "profileId" TEXT NOT NULL,
    "dayKey" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "zoneKey" TEXT NOT NULL DEFAULT '',
    "target" INTEGER NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "goldReward" INTEGER NOT NULL,
    "xpReward" INTEGER NOT NULL,
    "claimedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Bounty_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Bounty_profileId_dayKey_idx" ON "Bounty"("profileId", "dayKey");

-- CreateIndex
CREATE UNIQUE INDEX "Bounty_profileId_dayKey_kind_zoneKey_key" ON "Bounty"("profileId", "dayKey", "kind", "zoneKey");
