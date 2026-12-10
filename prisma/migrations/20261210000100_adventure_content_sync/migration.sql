-- Typed Adventure content: content sync writes these columns from packages/game-config.
-- Additive only: existing rows keep working with the defaults until `pnpm content:sync` runs.
ALTER TABLE "adventure_worlds"
  ADD COLUMN "theme" TEXT,
  ADD COLUMN "contentVersion" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "enabled" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "adventure_stages"
  ADD COLUMN "definition" JSONB,
  ADD COLUMN "contentVersion" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "enabled" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "adventure_matches"
  ADD COLUMN "stageVersion" INTEGER,
  ADD COLUMN "mapVersion" INTEGER,
  ADD COLUMN "mapSeed" BIGINT;
