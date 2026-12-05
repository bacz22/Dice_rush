BEGIN;
-- CreateTable
CREATE TABLE "multiplayer_rooms" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "hostId" TEXT,
    "status" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "matchId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "multiplayer_rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "multiplayer_members" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "playerId" TEXT,
    "displayName" TEXT NOT NULL,
    "slot" INTEGER NOT NULL,
    "isBot" BOOLEAN NOT NULL DEFAULT false,
    "ready" BOOLEAN NOT NULL DEFAULT false,
    "connected" BOOLEAN NOT NULL DEFAULT false,
    "disconnectUntil" TIMESTAMP(3),
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "multiplayer_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "multiplayer_matches" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "game" JSONB NOT NULL,
    "batches" JSONB NOT NULL,
    "receipts" JSONB NOT NULL,
    "result" JSONB,
    "deadlineAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "multiplayer_matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matchmaking_entries" (
    "playerId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sequence" BIGSERIAL NOT NULL,
    "roomId" TEXT,

    CONSTRAINT "matchmaking_entries_pkey" PRIMARY KEY ("playerId")
);

-- CreateIndex
CREATE UNIQUE INDEX "multiplayer_rooms_code_key" ON "multiplayer_rooms"("code");

-- CreateIndex
CREATE UNIQUE INDEX "multiplayer_rooms_matchId_key" ON "multiplayer_rooms"("matchId");

-- CreateIndex
CREATE INDEX "multiplayer_rooms_status_updatedAt_idx" ON "multiplayer_rooms"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "multiplayer_members_playerId_active_idx" ON "multiplayer_members"("playerId", "active");

-- CreateIndex
CREATE INDEX "multiplayer_members_disconnectUntil_idx" ON "multiplayer_members"("disconnectUntil");

-- CreateIndex
CREATE UNIQUE INDEX "multiplayer_members_roomId_slot_key" ON "multiplayer_members"("roomId", "slot");

-- CreateIndex
CREATE UNIQUE INDEX "multiplayer_members_roomId_playerId_key" ON "multiplayer_members"("roomId", "playerId");

-- CreateIndex
CREATE UNIQUE INDEX "multiplayer_matches_roomId_key" ON "multiplayer_matches"("roomId");

-- CreateIndex
CREATE INDEX "multiplayer_matches_status_deadlineAt_idx" ON "multiplayer_matches"("status", "deadlineAt");

-- CreateIndex
CREATE UNIQUE INDEX "matchmaking_entries_sequence_key" ON "matchmaking_entries"("sequence");

-- CreateIndex
CREATE INDEX "matchmaking_entries_roomId_sequence_idx" ON "matchmaking_entries"("roomId", "sequence");

-- AddForeignKey
ALTER TABLE "multiplayer_members" ADD CONSTRAINT "multiplayer_members_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "multiplayer_rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "multiplayer_matches" ADD CONSTRAINT "multiplayer_matches_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "multiplayer_rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "multiplayer_members_active_player_key" ON "multiplayer_members" ("playerId") WHERE "active" = true AND "playerId" IS NOT NULL;
COMMIT;
