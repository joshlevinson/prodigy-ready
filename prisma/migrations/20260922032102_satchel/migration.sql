-- CreateTable
CREATE TABLE "SatchelItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "profileId" TEXT NOT NULL,
    "itemKey" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SatchelItem_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "SatchelItem_profileId_idx" ON "SatchelItem"("profileId");

-- CreateIndex
CREATE UNIQUE INDEX "SatchelItem_profileId_itemKey_key" ON "SatchelItem"("profileId", "itemKey");
