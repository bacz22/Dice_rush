ALTER TABLE "wallets"
  ADD COLUMN "dice" INTEGER NOT NULL DEFAULT 25,
  ADD COLUMN "diceUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD CONSTRAINT "wallets_dice_bounds" CHECK ("dice" BETWEEN 0 AND 25);

CREATE TABLE "adventure_journeys" (
  "id" TEXT NOT NULL,
  "playerId" TEXT NOT NULL,
  "game" JSONB NOT NULL,
  "batches" JSONB NOT NULL,
  "receipts" JSONB NOT NULL,
  CONSTRAINT "adventure_journeys_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "adventure_journeys_playerId_key" ON "adventure_journeys"("playerId");
ALTER TABLE "adventure_journeys" ADD CONSTRAINT "adventure_journeys_playerId_fkey"
  FOREIGN KEY ("playerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
