/*
  Warnings:

  - You are about to drop the column `readabilityDc` on the `Passage` table. All the data in the column will be lost.
  - You are about to drop the column `readabilityKfg` on the `Passage` table. All the data in the column will be lost.
  - Added the required column `readabilityFk` to the `Passage` table without a default value. This is not possible if the table is not empty.
  - Added the required column `readabilityFog` to the `Passage` table without a default value. This is not possible if the table is not empty.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Passage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "targetBand" INTEGER NOT NULL,
    "wordCount" INTEGER NOT NULL,
    "readabilityFk" REAL NOT NULL,
    "readabilityFog" REAL NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'approved',
    "source" TEXT NOT NULL DEFAULT 'claude',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_Passage" ("body", "createdAt", "id", "source", "status", "targetBand", "title", "topic", "wordCount") SELECT "body", "createdAt", "id", "source", "status", "targetBand", "title", "topic", "wordCount" FROM "Passage";
DROP TABLE "Passage";
ALTER TABLE "new_Passage" RENAME TO "Passage";
CREATE INDEX "Passage_status_targetBand_idx" ON "Passage"("status", "targetBand");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
