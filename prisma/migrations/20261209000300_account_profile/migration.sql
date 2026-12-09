CREATE TYPE "ProfileAvatar" AS ENUM ('initials', 'knight', 'scout', 'mage');
CREATE TYPE "ProfileFrame" AS ENUM ('plain', 'gold', 'jade', 'ice');

ALTER TABLE "player_profiles"
  ADD COLUMN "avatarId" "ProfileAvatar" NOT NULL DEFAULT 'initials',
  ADD COLUMN "frameId" "ProfileFrame" NOT NULL DEFAULT 'plain';

CREATE TABLE "profile_name_requests" (
  "playerId" TEXT NOT NULL,
  "requestId" UUID NOT NULL,
  "fingerprint" TEXT NOT NULL,
  CONSTRAINT "profile_name_requests_pkey" PRIMARY KEY ("playerId", "requestId"),
  CONSTRAINT "profile_name_requests_playerId_fkey" FOREIGN KEY ("playerId")
    REFERENCES "player_profiles"("playerId") ON DELETE CASCADE ON UPDATE CASCADE
);
