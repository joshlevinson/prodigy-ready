-- CreateTable
CREATE TABLE "Profile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "displayName" TEXT NOT NULL,
    "avatarKey" TEXT NOT NULL DEFAULT 'wanderer',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Skill" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "blurb" TEXT NOT NULL,
    "targetBand" INTEGER NOT NULL
);

-- CreateTable
CREATE TABLE "Passage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "targetBand" INTEGER NOT NULL,
    "wordCount" INTEGER NOT NULL,
    "readabilityKfg" REAL NOT NULL,
    "readabilityDc" REAL NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'approved',
    "source" TEXT NOT NULL DEFAULT 'claude',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Item" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "skillId" TEXT NOT NULL,
    "passageId" TEXT,
    "type" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "difficulty" REAL NOT NULL,
    "seedBand" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "rejectCode" TEXT,
    "source" TEXT NOT NULL DEFAULT 'claude',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Item_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Item_passageId_fkey" FOREIGN KEY ("passageId") REFERENCES "Passage" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Attempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "profileId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "battleId" TEXT,
    "correct" BOOLEAN NOT NULL,
    "choiceIndex" INTEGER NOT NULL,
    "afterHint" BOOLEAN NOT NULL DEFAULT false,
    "msElapsed" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Attempt_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Attempt_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Attempt_battleId_fkey" FOREIGN KEY ("battleId") REFERENCES "Battle" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SkillState" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "profileId" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,
    "theta" REAL NOT NULL DEFAULT -0.75,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "lastSeenAt" DATETIME,
    CONSTRAINT "SkillState_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SkillState_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ItemState" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "profileId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "timesSeen" INTEGER NOT NULL DEFAULT 0,
    "consecutiveCorrect" INTEGER NOT NULL DEFAULT 0,
    "lastSeenAt" DATETIME,
    "nextDueAt" DATETIME,
    CONSTRAINT "ItemState_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ItemState_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Character" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "profileId" TEXT NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 1,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "gold" INTEGER NOT NULL DEFAULT 0,
    "hp" INTEGER NOT NULL DEFAULT 40,
    "maxHp" INTEGER NOT NULL DEFAULT 40,
    "equipped" TEXT NOT NULL DEFAULT '',
    "currentZoneId" TEXT,
    CONSTRAINT "Character_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Character_currentZoneId_fkey" FOREIGN KEY ("currentZoneId") REFERENCES "Zone" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Companion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "profileId" TEXT NOT NULL,
    "speciesKey" TEXT NOT NULL,
    "nickname" TEXT NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 1,
    "caughtAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Companion_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Zone" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "requiredLevel" INTEGER NOT NULL DEFAULT 1,
    "domains" TEXT NOT NULL,
    "tilemapKey" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "Battle" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "profileId" TEXT NOT NULL,
    "zoneId" TEXT,
    "passageId" TEXT,
    "enemyKey" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "outcome" TEXT,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" DATETIME,
    CONSTRAINT "Battle_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Battle_zoneId_fkey" FOREIGN KEY ("zoneId") REFERENCES "Zone" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Battle_passageId_fkey" FOREIGN KEY ("passageId") REFERENCES "Passage" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Skill_code_key" ON "Skill"("code");

-- CreateIndex
CREATE INDEX "Skill_domain_idx" ON "Skill"("domain");

-- CreateIndex
CREATE INDEX "Passage_status_targetBand_idx" ON "Passage"("status", "targetBand");

-- CreateIndex
CREATE INDEX "Item_skillId_status_difficulty_idx" ON "Item"("skillId", "status", "difficulty");

-- CreateIndex
CREATE INDEX "Item_passageId_idx" ON "Item"("passageId");

-- CreateIndex
CREATE INDEX "Attempt_profileId_createdAt_idx" ON "Attempt"("profileId", "createdAt");

-- CreateIndex
CREATE INDEX "Attempt_profileId_itemId_idx" ON "Attempt"("profileId", "itemId");

-- CreateIndex
CREATE UNIQUE INDEX "SkillState_profileId_skillId_key" ON "SkillState"("profileId", "skillId");

-- CreateIndex
CREATE INDEX "ItemState_profileId_nextDueAt_idx" ON "ItemState"("profileId", "nextDueAt");

-- CreateIndex
CREATE UNIQUE INDEX "ItemState_profileId_itemId_key" ON "ItemState"("profileId", "itemId");

-- CreateIndex
CREATE UNIQUE INDEX "Character_profileId_key" ON "Character"("profileId");

-- CreateIndex
CREATE INDEX "Companion_profileId_idx" ON "Companion"("profileId");

-- CreateIndex
CREATE UNIQUE INDEX "Zone_key_key" ON "Zone"("key");

-- CreateIndex
CREATE INDEX "Battle_profileId_startedAt_idx" ON "Battle"("profileId", "startedAt");
