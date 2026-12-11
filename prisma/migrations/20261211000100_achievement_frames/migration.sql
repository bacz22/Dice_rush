-- Achievement-only avatar frames (D17 Q10). Additive: existing frame choices stay valid and free.
ALTER TYPE "ProfileFrame" ADD VALUE IF NOT EXISTS 'champion';
ALTER TYPE "ProfileFrame" ADD VALUE IF NOT EXISTS 'starlight';

BEGIN;

CREATE TABLE "player_frames" (
    "playerId" TEXT NOT NULL,
    "frameId" "ProfileFrame" NOT NULL,
    "source" TEXT NOT NULL,
    "referenceId" TEXT NOT NULL,
    "acquiredAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "player_frames_pkey" PRIMARY KEY ("playerId", "frameId"),
    CONSTRAINT "player_frames_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

COMMIT;
