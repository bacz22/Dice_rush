BEGIN;

ALTER TABLE "adventure_worlds" ADD COLUMN "unlock" JSONB NOT NULL DEFAULT '[]';

CREATE TABLE "adventure_stage_unlocks" (
    "playerId" TEXT NOT NULL,
    "stageId" TEXT NOT NULL,
    "unlockedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "adventure_stage_unlocks_pkey" PRIMARY KEY ("playerId", "stageId"),
    CONSTRAINT "adventure_stage_unlocks_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "adventure_stage_unlocks_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "adventure_stages"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "adventure_stage_unlocks_stageId_idx" ON "adventure_stage_unlocks"("stageId");

-- Capture D07's old rights before moving to explicit rules. A target stage can already be
-- unlocked even when there is no progress or match row for that stage.
WITH playable AS (
    SELECT s."id", LAG(s."id") OVER (ORDER BY w."sortOrder", s."sortOrder", s."id") AS predecessor
    FROM "adventure_stages" AS s
    JOIN "adventure_worlds" AS w ON w."id" = s."worldId"
    WHERE s."enabled" AND w."enabled"
)
INSERT INTO "adventure_stage_unlocks" ("playerId", "stageId")
SELECT u."id", s."id" FROM "users" AS u CROSS JOIN playable AS s WHERE s.predecessor IS NULL
UNION ALL
SELECT p."playerId", s."id" FROM playable AS s
JOIN "adventure_progress" AS p ON p."stageId" = s.predecessor AND p."wins" > 0
UNION ALL
SELECT p."playerId", p."stageId" FROM "adventure_progress" AS p
UNION ALL
SELECT m."playerId", m."stageId" FROM "adventure_matches" AS m
ON CONFLICT ("playerId", "stageId") DO NOTHING;

-- Before D17, stored rules were generated from D07 order and never read by the server.
-- Express those defaults as omitted rules so their predecessor still follows enabled order.
UPDATE "adventure_stages"
SET "definition" = "definition" - 'unlock'
WHERE "definition" ? 'unlock';

COMMIT;
