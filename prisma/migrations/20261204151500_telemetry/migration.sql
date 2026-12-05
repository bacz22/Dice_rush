CREATE TABLE "telemetry_events" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "playerId" TEXT,
  "matchId" TEXT,
  "stageId" TEXT,
  "roomId" TEXT,
  "dedupeKey" TEXT,
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "data" JSONB,
  CONSTRAINT "telemetry_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "telemetry_events_dedupeKey_key" ON "telemetry_events"("dedupeKey");
CREATE INDEX "telemetry_events_name_occurredAt_idx" ON "telemetry_events"("name", "occurredAt");
CREATE INDEX "telemetry_events_playerId_occurredAt_idx" ON "telemetry_events"("playerId", "occurredAt");
