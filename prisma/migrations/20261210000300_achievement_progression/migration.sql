BEGIN;

ALTER TABLE "player_achievements"
    ADD COLUMN "definitionVersion" INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN "reward" JSONB;

CREATE TABLE "player_statistics" (
    "playerId" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "value" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "player_statistics_pkey" PRIMARY KEY ("playerId", "metric"),
    CONSTRAINT "player_statistics_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "player_stat_events" (
    "playerId" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,

    CONSTRAINT "player_stat_events_pkey" PRIMARY KEY ("playerId", "metric", "eventKey"),
    CONSTRAINT "player_stat_events_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

COMMIT;
