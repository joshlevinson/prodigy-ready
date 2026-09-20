/*
  Warnings:

  - You are about to drop the `Companion` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the column `domains` on the `Zone` table. All the data in the column will be lost.
  - You are about to drop the column `tilemapKey` on the `Zone` table. All the data in the column will be lost.
  - Added the required column `domain` to the `Zone` table without a default value. This is not possible if the table is not empty.
  - Added the required column `element` to the `Zone` table without a default value. This is not possible if the table is not empty.

*/
-- DropIndex
DROP INDEX "Companion_profileId_idx";

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "Companion";
PRAGMA foreign_keys=on;

-- CreateTable
CREATE TABLE "CaughtCreature" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "profileId" TEXT NOT NULL,
    "speciesKey" TEXT NOT NULL,
    "nickname" TEXT NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 1,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "stage" INTEGER NOT NULL DEFAULT 1,
    "teamSlot" INTEGER,
    "caughtAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CaughtCreature_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Character" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "profileId" TEXT NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 1,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "gold" INTEGER NOT NULL DEFAULT 0,
    "hp" INTEGER NOT NULL DEFAULT 40,
    "maxHp" INTEGER NOT NULL DEFAULT 40,
    "equipped" TEXT NOT NULL DEFAULT '',
    "unlockedZones" TEXT NOT NULL DEFAULT 'foundations',
    "currentZoneId" TEXT,
    CONSTRAINT "Character_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Character_currentZoneId_fkey" FOREIGN KEY ("currentZoneId") REFERENCES "Zone" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Character" ("currentZoneId", "equipped", "gold", "hp", "id", "level", "maxHp", "profileId", "xp") SELECT "currentZoneId", "equipped", "gold", "hp", "id", "level", "maxHp", "profileId", "xp" FROM "Character";
DROP TABLE "Character";
ALTER TABLE "new_Character" RENAME TO "Character";
CREATE UNIQUE INDEX "Character_profileId_key" ON "Character"("profileId");
CREATE TABLE "new_Zone" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "blurb" TEXT NOT NULL DEFAULT '',
    "requiredLevel" INTEGER NOT NULL DEFAULT 1,
    "domain" TEXT NOT NULL,
    "element" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL DEFAULT 0
);
INSERT INTO "new_Zone" ("id", "key", "name", "requiredLevel") SELECT "id", "key", "name", "requiredLevel" FROM "Zone";
DROP TABLE "Zone";
ALTER TABLE "new_Zone" RENAME TO "Zone";
CREATE UNIQUE INDEX "Zone_key_key" ON "Zone"("key");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "CaughtCreature_profileId_teamSlot_idx" ON "CaughtCreature"("profileId", "teamSlot");

-- CreateIndex
CREATE INDEX "CaughtCreature_profileId_speciesKey_idx" ON "CaughtCreature"("profileId", "speciesKey");
