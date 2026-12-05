-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "player_profiles" (
    "playerId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "xp" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "player_profiles_pkey" PRIMARY KEY ("playerId")
);

-- CreateTable
CREATE TABLE "auth_sessions" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "accessHash" TEXT NOT NULL,
    "refreshHash" TEXT NOT NULL,
    "accessExpiresAt" TIMESTAMP(3) NOT NULL,
    "refreshExpiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallets" (
    "playerId" TEXT NOT NULL,
    "gold" INTEGER NOT NULL DEFAULT 0,
    "energy" INTEGER NOT NULL DEFAULT 10,
    "energyUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallets_pkey" PRIMARY KEY ("playerId")
);

-- CreateTable
CREATE TABLE "wallet_transactions" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "balance" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "referenceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallet_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "adventure_worlds" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,

    CONSTRAINT "adventure_worlds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "adventure_stages" (
    "id" TEXT NOT NULL,
    "worldId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "board" JSONB NOT NULL,
    "mapVersion" INTEGER NOT NULL,
    "maxTurns" INTEGER NOT NULL,
    "twoStarTurnLimit" INTEGER NOT NULL,
    "threeStarMinRunCoins" INTEGER NOT NULL,
    "firstWinGold" INTEGER NOT NULL,
    "firstWinXp" INTEGER NOT NULL,
    "repeatWinGold" INTEGER NOT NULL,
    "repeatWinXp" INTEGER NOT NULL,

    CONSTRAINT "adventure_stages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "adventure_progress" (
    "playerId" TEXT NOT NULL,
    "stageId" TEXT NOT NULL,
    "bestStars" INTEGER NOT NULL DEFAULT 0,
    "bestTurns" INTEGER,
    "wins" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "adventure_progress_pkey" PRIMARY KEY ("playerId","stageId")
);

-- CreateTable
CREATE TABLE "adventure_matches" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "stageId" TEXT NOT NULL,
    "startRequestId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "game" JSONB NOT NULL,
    "batches" JSONB NOT NULL,
    "receipts" JSONB NOT NULL,
    "result" JSONB,
    "deadlineAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "adventure_matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quest_progress" (
    "playerId" TEXT NOT NULL,
    "questId" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "claimedAt" TIMESTAMP(3),

    CONSTRAINT "quest_progress_pkey" PRIMARY KEY ("playerId","questId","periodId")
);

-- CreateTable
CREATE TABLE "quest_events" (
    "playerId" TEXT NOT NULL,
    "questId" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,

    CONSTRAINT "quest_events_pkey" PRIMARY KEY ("playerId","questId","eventKey")
);

-- CreateTable
CREATE TABLE "player_achievements" (
    "playerId" TEXT NOT NULL,
    "achievementId" TEXT NOT NULL,
    "unlockedAt" TIMESTAMP(3) NOT NULL,
    "rewardedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "player_achievements_pkey" PRIMARY KEY ("playerId","achievementId")
);

-- CreateTable
CREATE TABLE "player_cosmetics" (
    "playerId" TEXT NOT NULL,
    "cosmeticId" TEXT NOT NULL,

    CONSTRAINT "player_cosmetics_pkey" PRIMARY KEY ("playerId","cosmeticId")
);

-- CreateTable
CREATE TABLE "player_equipment" (
    "playerId" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "cosmeticId" TEXT NOT NULL,

    CONSTRAINT "player_equipment_pkey" PRIMARY KEY ("playerId","slot")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "auth_sessions_accessHash_key" ON "auth_sessions"("accessHash");

-- CreateIndex
CREATE UNIQUE INDEX "auth_sessions_refreshHash_key" ON "auth_sessions"("refreshHash");

-- CreateIndex
CREATE INDEX "auth_sessions_playerId_idx" ON "auth_sessions"("playerId");

-- CreateIndex
CREATE INDEX "wallet_transactions_playerId_createdAt_id_idx" ON "wallet_transactions"("playerId", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_transactions_playerId_currency_reason_referenceId_key" ON "wallet_transactions"("playerId", "currency", "reason", "referenceId");

-- CreateIndex
CREATE UNIQUE INDEX "adventure_worlds_sortOrder_key" ON "adventure_worlds"("sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "adventure_stages_worldId_sortOrder_key" ON "adventure_stages"("worldId", "sortOrder");

-- CreateIndex
CREATE INDEX "adventure_matches_status_deadlineAt_idx" ON "adventure_matches"("status", "deadlineAt");

-- CreateIndex
CREATE UNIQUE INDEX "adventure_matches_playerId_startRequestId_key" ON "adventure_matches"("playerId", "startRequestId");

-- AddForeignKey
ALTER TABLE "player_profiles" ADD CONSTRAINT "player_profiles_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_transactions" ADD CONSTRAINT "wallet_transactions_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adventure_stages" ADD CONSTRAINT "adventure_stages_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "adventure_worlds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adventure_progress" ADD CONSTRAINT "adventure_progress_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adventure_progress" ADD CONSTRAINT "adventure_progress_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "adventure_stages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adventure_matches" ADD CONSTRAINT "adventure_matches_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adventure_matches" ADD CONSTRAINT "adventure_matches_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "adventure_stages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quest_progress" ADD CONSTRAINT "quest_progress_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quest_events" ADD CONSTRAINT "quest_events_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_achievements" ADD CONSTRAINT "player_achievements_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_cosmetics" ADD CONSTRAINT "player_cosmetics_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_equipment" ADD CONSTRAINT "player_equipment_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


CREATE UNIQUE INDEX "adventure_matches_one_active_per_player" ON "adventure_matches" ("playerId") WHERE "status" = 'ACTIVE';
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_valid_balance" CHECK ("gold" >= 0 AND "energy" BETWEEN 0 AND 10);

INSERT INTO "adventure_worlds" ("id", "title", "description", "sortOrder") VALUES ('green', 'Thung lũng Xanh', 'Đường mòn qua đồng cỏ và những chiếc cầu gỗ.', 1);
INSERT INTO "adventure_stages" ("id", "worldId", "title", "description", "sortOrder", "board", "mapVersion", "maxTurns", "twoStarTurnLimit", "threeStarMinRunCoins", "firstWinGold", "firstWinXp", "repeatWinGold", "repeatWinXp") VALUES ('green-1', 'green', 'Đường mòn ban mai', 'Làm quen với nhánh rẽ và về đích đúng số bước.', 1, '{"id":"adventure-green-1","version":1,"seed":42,"startNodeId":"n0","finishNodeId":"n21","nodes":[{"id":"n0","x":0,"y":2,"tile":"NORMAL"},{"id":"n1","x":1,"y":2,"tile":"NORMAL"},{"id":"n2","x":2,"y":2,"tile":"NORMAL"},{"id":"n3","x":3,"y":2,"tile":"NORMAL"},{"id":"n4","x":4,"y":2,"tile":"NORMAL"},{"id":"n5","x":5,"y":2,"tile":"MYSTERY"},{"id":"n6","x":6,"y":2,"tile":"NORMAL"},{"id":"n7","x":7,"y":2,"tile":"NORMAL"},{"id":"n8","x":7,"y":3,"tile":"COIN"},{"id":"n9","x":7,"y":4,"tile":"NORMAL"},{"id":"n10","x":6,"y":4,"tile":"NORMAL"},{"id":"n11","x":5,"y":4,"tile":"NORMAL"},{"id":"n12","x":4,"y":4,"tile":"NORMAL"},{"id":"n13","x":3,"y":4,"tile":"NORMAL"},{"id":"n14","x":2,"y":4,"tile":"BOOST"},{"id":"n15","x":1,"y":4,"tile":"NORMAL"},{"id":"n16","x":0,"y":4,"tile":"BOOST"},{"id":"n17","x":0,"y":5,"tile":"NORMAL"},{"id":"n18","x":0,"y":6,"tile":"NORMAL"},{"id":"n19","x":1,"y":6,"tile":"NORMAL"},{"id":"n20","x":2,"y":6,"tile":"NORMAL"},{"id":"n21","x":3,"y":6,"tile":"NORMAL"},{"id":"s0","x":3,"y":1,"tile":"NORMAL"},{"id":"s1","x":4,"y":1,"tile":"TRAP"},{"id":"s2","x":5,"y":1,"tile":"NORMAL"},{"id":"s3","x":4,"y":5,"tile":"NORMAL"},{"id":"s4","x":3,"y":5,"tile":"NORMAL"},{"id":"s5","x":2,"y":5,"tile":"COIN"}],"edges":[{"id":"e0","from":"n0","to":"n1","priority":0},{"id":"e1","from":"n1","to":"n2","priority":0},{"id":"e2","from":"n2","to":"n3","priority":0},{"id":"e3","from":"n3","to":"n4","priority":0},{"id":"e4","from":"n4","to":"n5","priority":0},{"id":"e5","from":"n5","to":"n6","priority":0},{"id":"e6","from":"n6","to":"n7","priority":0},{"id":"e7","from":"n7","to":"n8","priority":0},{"id":"e8","from":"n8","to":"n9","priority":0},{"id":"e9","from":"n9","to":"n10","priority":0},{"id":"e10","from":"n10","to":"n11","priority":0},{"id":"e11","from":"n11","to":"n12","priority":0},{"id":"e12","from":"n12","to":"n13","priority":0},{"id":"e13","from":"n13","to":"n14","priority":0},{"id":"e14","from":"n14","to":"n15","priority":0},{"id":"e15","from":"n15","to":"n16","priority":0},{"id":"e16","from":"n16","to":"n17","priority":0},{"id":"e17","from":"n17","to":"n18","priority":0},{"id":"e18","from":"n18","to":"n19","priority":0},{"id":"e19","from":"n19","to":"n20","priority":0},{"id":"e20","from":"n20","to":"n21","priority":0},{"id":"n3-s0","from":"n3","to":"s0","priority":1},{"id":"s0-s1","from":"s0","to":"s1","priority":1},{"id":"s1-s2","from":"s1","to":"s2","priority":1},{"id":"s2-n6","from":"s2","to":"n6","priority":1},{"id":"n12-s3","from":"n12","to":"s3","priority":1},{"id":"s3-s4","from":"s3","to":"s4","priority":1},{"id":"s4-s5","from":"s4","to":"s5","priority":1},{"id":"s5-n15","from":"s5","to":"n15","priority":1}],"tileConfig":{"boostSteps":2,"trapSteps":2,"coinValue":1,"mystery":["BOOST_1","TRAP_1","COIN_1"]}}', 1, 24, 14, 2, 30, 20, 10, 10);
INSERT INTO "adventure_stages" ("id", "worldId", "title", "description", "sortOrder", "board", "mapVersion", "maxTurns", "twoStarTurnLimit", "threeStarMinRunCoins", "firstWinGold", "firstWinXp", "repeatWinGold", "repeatWinXp") VALUES ('green-2', 'green', 'Cầu gỗ', 'Chọn đường qua khúc cua và thu xu trên đường.', 2, '{"id":"adventure-green-2","version":1,"seed":62,"startNodeId":"n0","finishNodeId":"n21","nodes":[{"id":"n0","x":0,"y":2,"tile":"NORMAL"},{"id":"n1","x":1,"y":2,"tile":"NORMAL"},{"id":"n2","x":2,"y":2,"tile":"NORMAL"},{"id":"n3","x":3,"y":2,"tile":"NORMAL"},{"id":"n4","x":4,"y":2,"tile":"NORMAL"},{"id":"n5","x":5,"y":2,"tile":"MYSTERY"},{"id":"n6","x":6,"y":2,"tile":"NORMAL"},{"id":"n7","x":7,"y":2,"tile":"NORMAL"},{"id":"n8","x":7,"y":3,"tile":"BOOST"},{"id":"n9","x":7,"y":4,"tile":"NORMAL"},{"id":"n10","x":6,"y":4,"tile":"NORMAL"},{"id":"n11","x":5,"y":4,"tile":"NORMAL"},{"id":"n12","x":4,"y":4,"tile":"NORMAL"},{"id":"n13","x":3,"y":4,"tile":"NORMAL"},{"id":"n14","x":2,"y":4,"tile":"TRAP"},{"id":"n15","x":1,"y":4,"tile":"NORMAL"},{"id":"n16","x":0,"y":4,"tile":"COIN"},{"id":"n17","x":0,"y":5,"tile":"NORMAL"},{"id":"n18","x":0,"y":6,"tile":"BOOST"},{"id":"n19","x":1,"y":6,"tile":"NORMAL"},{"id":"n20","x":2,"y":6,"tile":"NORMAL"},{"id":"n21","x":3,"y":6,"tile":"NORMAL"},{"id":"s0","x":3,"y":1,"tile":"NORMAL"},{"id":"s1","x":4,"y":1,"tile":"NORMAL"},{"id":"s2","x":5,"y":1,"tile":"NORMAL"},{"id":"s3","x":4,"y":5,"tile":"NORMAL"},{"id":"s4","x":3,"y":5,"tile":"NORMAL"},{"id":"s5","x":2,"y":5,"tile":"COIN"}],"edges":[{"id":"e0","from":"n0","to":"n1","priority":0},{"id":"e1","from":"n1","to":"n2","priority":0},{"id":"e2","from":"n2","to":"n3","priority":0},{"id":"e3","from":"n3","to":"n4","priority":0},{"id":"e4","from":"n4","to":"n5","priority":0},{"id":"e5","from":"n5","to":"n6","priority":0},{"id":"e6","from":"n6","to":"n7","priority":0},{"id":"e7","from":"n7","to":"n8","priority":0},{"id":"e8","from":"n8","to":"n9","priority":0},{"id":"e9","from":"n9","to":"n10","priority":0},{"id":"e10","from":"n10","to":"n11","priority":0},{"id":"e11","from":"n11","to":"n12","priority":0},{"id":"e12","from":"n12","to":"n13","priority":0},{"id":"e13","from":"n13","to":"n14","priority":0},{"id":"e14","from":"n14","to":"n15","priority":0},{"id":"e15","from":"n15","to":"n16","priority":0},{"id":"e16","from":"n16","to":"n17","priority":0},{"id":"e17","from":"n17","to":"n18","priority":0},{"id":"e18","from":"n18","to":"n19","priority":0},{"id":"e19","from":"n19","to":"n20","priority":0},{"id":"e20","from":"n20","to":"n21","priority":0},{"id":"n3-s0","from":"n3","to":"s0","priority":1},{"id":"s0-s1","from":"s0","to":"s1","priority":1},{"id":"s1-s2","from":"s1","to":"s2","priority":1},{"id":"s2-n6","from":"s2","to":"n6","priority":1},{"id":"n12-s3","from":"n12","to":"s3","priority":1},{"id":"s3-s4","from":"s3","to":"s4","priority":1},{"id":"s4-s5","from":"s4","to":"s5","priority":1},{"id":"s5-n15","from":"s5","to":"n15","priority":1}],"tileConfig":{"boostSteps":2,"trapSteps":2,"coinValue":1,"mystery":["BOOST_1","TRAP_1","COIN_1"]}}', 1, 24, 13, 2, 32, 22, 10, 10);
INSERT INTO "adventure_stages" ("id", "worldId", "title", "description", "sortOrder", "board", "mapVersion", "maxTurns", "twoStarTurnLimit", "threeStarMinRunCoins", "firstWinGold", "firstWinXp", "repeatWinGold", "repeatWinXp") VALUES ('green-3', 'green', 'Bãi cỏ quanh co', 'Tìm đường tránh bẫy và dùng ô tăng tốc.', 3, '{"id":"adventure-green-3","version":1,"seed":117,"startNodeId":"n0","finishNodeId":"n21","nodes":[{"id":"n0","x":0,"y":2,"tile":"NORMAL"},{"id":"n1","x":1,"y":2,"tile":"NORMAL"},{"id":"n2","x":2,"y":2,"tile":"NORMAL"},{"id":"n3","x":3,"y":2,"tile":"NORMAL"},{"id":"n4","x":4,"y":2,"tile":"NORMAL"},{"id":"n5","x":5,"y":2,"tile":"MYSTERY"},{"id":"n6","x":6,"y":2,"tile":"NORMAL"},{"id":"n7","x":7,"y":2,"tile":"NORMAL"},{"id":"n8","x":7,"y":3,"tile":"BOOST"},{"id":"n9","x":7,"y":4,"tile":"NORMAL"},{"id":"n10","x":6,"y":4,"tile":"NORMAL"},{"id":"n11","x":5,"y":4,"tile":"NORMAL"},{"id":"n12","x":4,"y":4,"tile":"NORMAL"},{"id":"n13","x":3,"y":4,"tile":"NORMAL"},{"id":"n14","x":2,"y":4,"tile":"NORMAL"},{"id":"n15","x":1,"y":4,"tile":"NORMAL"},{"id":"n16","x":0,"y":4,"tile":"COIN"},{"id":"n17","x":0,"y":5,"tile":"NORMAL"},{"id":"n18","x":0,"y":6,"tile":"TRAP"},{"id":"n19","x":1,"y":6,"tile":"NORMAL"},{"id":"n20","x":2,"y":6,"tile":"NORMAL"},{"id":"n21","x":3,"y":6,"tile":"NORMAL"},{"id":"s0","x":3,"y":1,"tile":"NORMAL"},{"id":"s1","x":4,"y":1,"tile":"BOOST"},{"id":"s2","x":5,"y":1,"tile":"NORMAL"},{"id":"s3","x":4,"y":5,"tile":"NORMAL"},{"id":"s4","x":3,"y":5,"tile":"NORMAL"},{"id":"s5","x":2,"y":5,"tile":"COIN"}],"edges":[{"id":"e0","from":"n0","to":"n1","priority":0},{"id":"e1","from":"n1","to":"n2","priority":0},{"id":"e2","from":"n2","to":"n3","priority":0},{"id":"e3","from":"n3","to":"n4","priority":0},{"id":"e4","from":"n4","to":"n5","priority":0},{"id":"e5","from":"n5","to":"n6","priority":0},{"id":"e6","from":"n6","to":"n7","priority":0},{"id":"e7","from":"n7","to":"n8","priority":0},{"id":"e8","from":"n8","to":"n9","priority":0},{"id":"e9","from":"n9","to":"n10","priority":0},{"id":"e10","from":"n10","to":"n11","priority":0},{"id":"e11","from":"n11","to":"n12","priority":0},{"id":"e12","from":"n12","to":"n13","priority":0},{"id":"e13","from":"n13","to":"n14","priority":0},{"id":"e14","from":"n14","to":"n15","priority":0},{"id":"e15","from":"n15","to":"n16","priority":0},{"id":"e16","from":"n16","to":"n17","priority":0},{"id":"e17","from":"n17","to":"n18","priority":0},{"id":"e18","from":"n18","to":"n19","priority":0},{"id":"e19","from":"n19","to":"n20","priority":0},{"id":"e20","from":"n20","to":"n21","priority":0},{"id":"n3-s0","from":"n3","to":"s0","priority":1},{"id":"s0-s1","from":"s0","to":"s1","priority":1},{"id":"s1-s2","from":"s1","to":"s2","priority":1},{"id":"s2-n6","from":"s2","to":"n6","priority":1},{"id":"n12-s3","from":"n12","to":"s3","priority":1},{"id":"s3-s4","from":"s3","to":"s4","priority":1},{"id":"s4-s5","from":"s4","to":"s5","priority":1},{"id":"s5-n15","from":"s5","to":"n15","priority":1}],"tileConfig":{"boostSteps":2,"trapSteps":2,"coinValue":1,"mystery":["BOOST_1","TRAP_1","COIN_1"]}}', 1, 24, 13, 2, 34, 24, 10, 10);
INSERT INTO "adventure_stages" ("id", "worldId", "title", "description", "sortOrder", "board", "mapVersion", "maxTurns", "twoStarTurnLimit", "threeStarMinRunCoins", "firstWinGold", "firstWinXp", "repeatWinGold", "repeatWinXp") VALUES ('green-4', 'green', 'Rìa khu rừng', 'Quản lý Xúc xắc kép trước khi tiến vào đường cuối.', 4, '{"id":"adventure-green-4","version":1,"seed":155,"startNodeId":"n0","finishNodeId":"n21","nodes":[{"id":"n0","x":0,"y":2,"tile":"NORMAL"},{"id":"n1","x":1,"y":2,"tile":"NORMAL"},{"id":"n2","x":2,"y":2,"tile":"NORMAL"},{"id":"n3","x":3,"y":2,"tile":"NORMAL"},{"id":"n4","x":4,"y":2,"tile":"NORMAL"},{"id":"n5","x":5,"y":2,"tile":"MYSTERY"},{"id":"n6","x":6,"y":2,"tile":"NORMAL"},{"id":"n7","x":7,"y":2,"tile":"NORMAL"},{"id":"n8","x":7,"y":3,"tile":"COIN"},{"id":"n9","x":7,"y":4,"tile":"NORMAL"},{"id":"n10","x":6,"y":4,"tile":"NORMAL"},{"id":"n11","x":5,"y":4,"tile":"NORMAL"},{"id":"n12","x":4,"y":4,"tile":"NORMAL"},{"id":"n13","x":3,"y":4,"tile":"NORMAL"},{"id":"n14","x":2,"y":4,"tile":"BOOST"},{"id":"n15","x":1,"y":4,"tile":"NORMAL"},{"id":"n16","x":0,"y":4,"tile":"BOOST"},{"id":"n17","x":0,"y":5,"tile":"NORMAL"},{"id":"n18","x":0,"y":6,"tile":"NORMAL"},{"id":"n19","x":1,"y":6,"tile":"NORMAL"},{"id":"n20","x":2,"y":6,"tile":"NORMAL"},{"id":"n21","x":3,"y":6,"tile":"NORMAL"},{"id":"s0","x":3,"y":1,"tile":"NORMAL"},{"id":"s1","x":4,"y":1,"tile":"TRAP"},{"id":"s2","x":5,"y":1,"tile":"NORMAL"},{"id":"s3","x":4,"y":5,"tile":"NORMAL"},{"id":"s4","x":3,"y":5,"tile":"NORMAL"},{"id":"s5","x":2,"y":5,"tile":"COIN"}],"edges":[{"id":"e0","from":"n0","to":"n1","priority":0},{"id":"e1","from":"n1","to":"n2","priority":0},{"id":"e2","from":"n2","to":"n3","priority":0},{"id":"e3","from":"n3","to":"n4","priority":0},{"id":"e4","from":"n4","to":"n5","priority":0},{"id":"e5","from":"n5","to":"n6","priority":0},{"id":"e6","from":"n6","to":"n7","priority":0},{"id":"e7","from":"n7","to":"n8","priority":0},{"id":"e8","from":"n8","to":"n9","priority":0},{"id":"e9","from":"n9","to":"n10","priority":0},{"id":"e10","from":"n10","to":"n11","priority":0},{"id":"e11","from":"n11","to":"n12","priority":0},{"id":"e12","from":"n12","to":"n13","priority":0},{"id":"e13","from":"n13","to":"n14","priority":0},{"id":"e14","from":"n14","to":"n15","priority":0},{"id":"e15","from":"n15","to":"n16","priority":0},{"id":"e16","from":"n16","to":"n17","priority":0},{"id":"e17","from":"n17","to":"n18","priority":0},{"id":"e18","from":"n18","to":"n19","priority":0},{"id":"e19","from":"n19","to":"n20","priority":0},{"id":"e20","from":"n20","to":"n21","priority":0},{"id":"n3-s0","from":"n3","to":"s0","priority":1},{"id":"s0-s1","from":"s0","to":"s1","priority":1},{"id":"s1-s2","from":"s1","to":"s2","priority":1},{"id":"s2-n6","from":"s2","to":"n6","priority":1},{"id":"n12-s3","from":"n12","to":"s3","priority":1},{"id":"s3-s4","from":"s3","to":"s4","priority":1},{"id":"s4-s5","from":"s4","to":"s5","priority":1},{"id":"s5-n15","from":"s5","to":"n15","priority":1}],"tileConfig":{"boostSteps":2,"trapSteps":2,"coinValue":1,"mystery":["BOOST_1","TRAP_1","COIN_1"]}}', 1, 23, 12, 2, 36, 26, 10, 10);
INSERT INTO "adventure_stages" ("id", "worldId", "title", "description", "sortOrder", "board", "mapVersion", "maxTurns", "twoStarTurnLimit", "threeStarMinRunCoins", "firstWinGold", "firstWinXp", "repeatWinGold", "repeatWinXp") VALUES ('green-5', 'green', 'Vòng đua thung lũng', 'Kết thúc hành trình thung lũng bằng một lượt về đích chính xác.', 5, '{"id":"adventure-green-5","version":1,"seed":230,"startNodeId":"n0","finishNodeId":"n21","nodes":[{"id":"n0","x":0,"y":2,"tile":"NORMAL"},{"id":"n1","x":1,"y":2,"tile":"NORMAL"},{"id":"n2","x":2,"y":2,"tile":"NORMAL"},{"id":"n3","x":3,"y":2,"tile":"NORMAL"},{"id":"n4","x":4,"y":2,"tile":"NORMAL"},{"id":"n5","x":5,"y":2,"tile":"BOOST"},{"id":"n6","x":6,"y":2,"tile":"NORMAL"},{"id":"n7","x":7,"y":2,"tile":"NORMAL"},{"id":"n8","x":7,"y":3,"tile":"NORMAL"},{"id":"n9","x":7,"y":4,"tile":"NORMAL"},{"id":"n10","x":6,"y":4,"tile":"MYSTERY"},{"id":"n11","x":5,"y":4,"tile":"NORMAL"},{"id":"n12","x":4,"y":4,"tile":"NORMAL"},{"id":"n13","x":3,"y":4,"tile":"NORMAL"},{"id":"n14","x":2,"y":4,"tile":"COIN"},{"id":"n15","x":1,"y":4,"tile":"NORMAL"},{"id":"n16","x":0,"y":4,"tile":"NORMAL"},{"id":"n17","x":0,"y":5,"tile":"NORMAL"},{"id":"n18","x":0,"y":6,"tile":"BOOST"},{"id":"n19","x":1,"y":6,"tile":"NORMAL"},{"id":"n20","x":2,"y":6,"tile":"NORMAL"},{"id":"n21","x":3,"y":6,"tile":"NORMAL"},{"id":"s0","x":3,"y":1,"tile":"NORMAL"},{"id":"s1","x":4,"y":1,"tile":"TRAP"},{"id":"s2","x":5,"y":1,"tile":"NORMAL"},{"id":"s3","x":4,"y":5,"tile":"NORMAL"},{"id":"s4","x":3,"y":5,"tile":"NORMAL"},{"id":"s5","x":2,"y":5,"tile":"COIN"}],"edges":[{"id":"e0","from":"n0","to":"n1","priority":0},{"id":"e1","from":"n1","to":"n2","priority":0},{"id":"e2","from":"n2","to":"n3","priority":0},{"id":"e3","from":"n3","to":"n4","priority":0},{"id":"e4","from":"n4","to":"n5","priority":0},{"id":"e5","from":"n5","to":"n6","priority":0},{"id":"e6","from":"n6","to":"n7","priority":0},{"id":"e7","from":"n7","to":"n8","priority":0},{"id":"e8","from":"n8","to":"n9","priority":0},{"id":"e9","from":"n9","to":"n10","priority":0},{"id":"e10","from":"n10","to":"n11","priority":0},{"id":"e11","from":"n11","to":"n12","priority":0},{"id":"e12","from":"n12","to":"n13","priority":0},{"id":"e13","from":"n13","to":"n14","priority":0},{"id":"e14","from":"n14","to":"n15","priority":0},{"id":"e15","from":"n15","to":"n16","priority":0},{"id":"e16","from":"n16","to":"n17","priority":0},{"id":"e17","from":"n17","to":"n18","priority":0},{"id":"e18","from":"n18","to":"n19","priority":0},{"id":"e19","from":"n19","to":"n20","priority":0},{"id":"e20","from":"n20","to":"n21","priority":0},{"id":"n3-s0","from":"n3","to":"s0","priority":1},{"id":"s0-s1","from":"s0","to":"s1","priority":1},{"id":"s1-s2","from":"s1","to":"s2","priority":1},{"id":"s2-n6","from":"s2","to":"n6","priority":1},{"id":"n12-s3","from":"n12","to":"s3","priority":1},{"id":"s3-s4","from":"s3","to":"s4","priority":1},{"id":"s4-s5","from":"s4","to":"s5","priority":1},{"id":"s5-n15","from":"s5","to":"n15","priority":1}],"tileConfig":{"boostSteps":2,"trapSteps":2,"coinValue":1,"mystery":["BOOST_1","TRAP_1","COIN_1"]}}', 1, 23, 12, 2, 38, 28, 10, 10);
INSERT INTO "adventure_worlds" ("id", "title", "description", "sortOrder") VALUES ('ice', 'Vương quốc Băng', 'Sân đua giữa hồ đóng băng và những cổng pha lê.', 2);
INSERT INTO "adventure_stages" ("id", "worldId", "title", "description", "sortOrder", "board", "mapVersion", "maxTurns", "twoStarTurnLimit", "threeStarMinRunCoins", "firstWinGold", "firstWinXp", "repeatWinGold", "repeatWinXp") VALUES ('ice-1', 'ice', 'Lối vào vương quốc', 'Đi qua sân băng và thu đủ xu trước khi về đích.', 1, '{"id":"adventure-ice-1","version":1,"seed":314,"startNodeId":"n0","finishNodeId":"n21","nodes":[{"id":"n0","x":4,"y":0,"tile":"NORMAL"},{"id":"n1","x":4,"y":1,"tile":"NORMAL"},{"id":"n2","x":4,"y":2,"tile":"NORMAL"},{"id":"n3","x":4,"y":3,"tile":"NORMAL"},{"id":"n4","x":4,"y":4,"tile":"NORMAL"},{"id":"n5","x":4,"y":5,"tile":"NORMAL"},{"id":"n6","x":4,"y":6,"tile":"NORMAL"},{"id":"n7","x":4,"y":7,"tile":"NORMAL"},{"id":"n8","x":3,"y":7,"tile":"NORMAL"},{"id":"n9","x":2,"y":7,"tile":"NORMAL"},{"id":"n10","x":2,"y":6,"tile":"BOOST"},{"id":"n11","x":2,"y":5,"tile":"NORMAL"},{"id":"n12","x":2,"y":4,"tile":"NORMAL"},{"id":"n13","x":2,"y":3,"tile":"NORMAL"},{"id":"n14","x":2,"y":2,"tile":"COIN"},{"id":"n15","x":2,"y":1,"tile":"NORMAL"},{"id":"n16","x":2,"y":0,"tile":"TRAP"},{"id":"n17","x":1,"y":0,"tile":"NORMAL"},{"id":"n18","x":0,"y":0,"tile":"MYSTERY"},{"id":"n19","x":0,"y":1,"tile":"NORMAL"},{"id":"n20","x":0,"y":2,"tile":"NORMAL"},{"id":"n21","x":0,"y":3,"tile":"NORMAL"},{"id":"s0","x":5,"y":3,"tile":"NORMAL"},{"id":"s1","x":5,"y":4,"tile":"BOOST"},{"id":"s2","x":5,"y":5,"tile":"NORMAL"},{"id":"s3","x":1,"y":4,"tile":"NORMAL"},{"id":"s4","x":1,"y":3,"tile":"NORMAL"},{"id":"s5","x":1,"y":2,"tile":"COIN"}],"edges":[{"id":"e0","from":"n0","to":"n1","priority":0},{"id":"e1","from":"n1","to":"n2","priority":0},{"id":"e2","from":"n2","to":"n3","priority":0},{"id":"e3","from":"n3","to":"n4","priority":0},{"id":"e4","from":"n4","to":"n5","priority":0},{"id":"e5","from":"n5","to":"n6","priority":0},{"id":"e6","from":"n6","to":"n7","priority":0},{"id":"e7","from":"n7","to":"n8","priority":0},{"id":"e8","from":"n8","to":"n9","priority":0},{"id":"e9","from":"n9","to":"n10","priority":0},{"id":"e10","from":"n10","to":"n11","priority":0},{"id":"e11","from":"n11","to":"n12","priority":0},{"id":"e12","from":"n12","to":"n13","priority":0},{"id":"e13","from":"n13","to":"n14","priority":0},{"id":"e14","from":"n14","to":"n15","priority":0},{"id":"e15","from":"n15","to":"n16","priority":0},{"id":"e16","from":"n16","to":"n17","priority":0},{"id":"e17","from":"n17","to":"n18","priority":0},{"id":"e18","from":"n18","to":"n19","priority":0},{"id":"e19","from":"n19","to":"n20","priority":0},{"id":"e20","from":"n20","to":"n21","priority":0},{"id":"n3-s0","from":"n3","to":"s0","priority":1},{"id":"s0-s1","from":"s0","to":"s1","priority":1},{"id":"s1-s2","from":"s1","to":"s2","priority":1},{"id":"s2-n6","from":"s2","to":"n6","priority":1},{"id":"n12-s3","from":"n12","to":"s3","priority":1},{"id":"s3-s4","from":"s3","to":"s4","priority":1},{"id":"s4-s5","from":"s4","to":"s5","priority":1},{"id":"s5-n15","from":"s5","to":"n15","priority":1}],"tileConfig":{"boostSteps":2,"trapSteps":2,"coinValue":1,"mystery":["BOOST_1","TRAP_1","COIN_1"]}}', 1, 23, 12, 2, 40, 30, 10, 10);
INSERT INTO "adventure_stages" ("id", "worldId", "title", "description", "sortOrder", "board", "mapVersion", "maxTurns", "twoStarTurnLimit", "threeStarMinRunCoins", "firstWinGold", "firstWinXp", "repeatWinGold", "repeatWinXp") VALUES ('ice-2', 'ice', 'Hồ đóng băng', 'Cân nhắc đường vòng khi có nhiều nhánh khả thi.', 2, '{"id":"adventure-ice-2","version":1,"seed":379,"startNodeId":"n0","finishNodeId":"n21","nodes":[{"id":"n0","x":4,"y":0,"tile":"NORMAL"},{"id":"n1","x":4,"y":1,"tile":"NORMAL"},{"id":"n2","x":4,"y":2,"tile":"NORMAL"},{"id":"n3","x":4,"y":3,"tile":"NORMAL"},{"id":"n4","x":4,"y":4,"tile":"NORMAL"},{"id":"n5","x":4,"y":5,"tile":"COIN"},{"id":"n6","x":4,"y":6,"tile":"NORMAL"},{"id":"n7","x":4,"y":7,"tile":"NORMAL"},{"id":"n8","x":3,"y":7,"tile":"COIN"},{"id":"n9","x":2,"y":7,"tile":"NORMAL"},{"id":"n10","x":2,"y":6,"tile":"BOOST"},{"id":"n11","x":2,"y":5,"tile":"NORMAL"},{"id":"n12","x":2,"y":4,"tile":"NORMAL"},{"id":"n13","x":2,"y":3,"tile":"NORMAL"},{"id":"n14","x":2,"y":2,"tile":"TRAP"},{"id":"n15","x":2,"y":1,"tile":"NORMAL"},{"id":"n16","x":2,"y":0,"tile":"BOOST"},{"id":"n17","x":1,"y":0,"tile":"NORMAL"},{"id":"n18","x":0,"y":0,"tile":"NORMAL"},{"id":"n19","x":0,"y":1,"tile":"NORMAL"},{"id":"n20","x":0,"y":2,"tile":"NORMAL"},{"id":"n21","x":0,"y":3,"tile":"NORMAL"},{"id":"s0","x":5,"y":3,"tile":"NORMAL"},{"id":"s1","x":5,"y":4,"tile":"NORMAL"},{"id":"s2","x":5,"y":5,"tile":"NORMAL"},{"id":"s3","x":1,"y":4,"tile":"NORMAL"},{"id":"s4","x":1,"y":3,"tile":"NORMAL"},{"id":"s5","x":1,"y":2,"tile":"MYSTERY"}],"edges":[{"id":"e0","from":"n0","to":"n1","priority":0},{"id":"e1","from":"n1","to":"n2","priority":0},{"id":"e2","from":"n2","to":"n3","priority":0},{"id":"e3","from":"n3","to":"n4","priority":0},{"id":"e4","from":"n4","to":"n5","priority":0},{"id":"e5","from":"n5","to":"n6","priority":0},{"id":"e6","from":"n6","to":"n7","priority":0},{"id":"e7","from":"n7","to":"n8","priority":0},{"id":"e8","from":"n8","to":"n9","priority":0},{"id":"e9","from":"n9","to":"n10","priority":0},{"id":"e10","from":"n10","to":"n11","priority":0},{"id":"e11","from":"n11","to":"n12","priority":0},{"id":"e12","from":"n12","to":"n13","priority":0},{"id":"e13","from":"n13","to":"n14","priority":0},{"id":"e14","from":"n14","to":"n15","priority":0},{"id":"e15","from":"n15","to":"n16","priority":0},{"id":"e16","from":"n16","to":"n17","priority":0},{"id":"e17","from":"n17","to":"n18","priority":0},{"id":"e18","from":"n18","to":"n19","priority":0},{"id":"e19","from":"n19","to":"n20","priority":0},{"id":"e20","from":"n20","to":"n21","priority":0},{"id":"n3-s0","from":"n3","to":"s0","priority":1},{"id":"s0-s1","from":"s0","to":"s1","priority":1},{"id":"s1-s2","from":"s1","to":"s2","priority":1},{"id":"s2-n6","from":"s2","to":"n6","priority":1},{"id":"n12-s3","from":"n12","to":"s3","priority":1},{"id":"s3-s4","from":"s3","to":"s4","priority":1},{"id":"s4-s5","from":"s4","to":"s5","priority":1},{"id":"s5-n15","from":"s5","to":"n15","priority":1}],"tileConfig":{"boostSteps":2,"trapSteps":2,"coinValue":1,"mystery":["BOOST_1","TRAP_1","COIN_1"]}}', 1, 23, 12, 2, 42, 32, 10, 10);
INSERT INTO "adventure_stages" ("id", "worldId", "title", "description", "sortOrder", "board", "mapVersion", "maxTurns", "twoStarTurnLimit", "threeStarMinRunCoins", "firstWinGold", "firstWinXp", "repeatWinGold", "repeatWinXp") VALUES ('ice-3', 'ice', 'Đèo tuyết', 'Vượt bẫy, tận dụng tăng tốc và giữ lượt dùng Xúc xắc kép.', 3, '{"id":"adventure-ice-3","version":1,"seed":423,"startNodeId":"n0","finishNodeId":"n21","nodes":[{"id":"n0","x":4,"y":0,"tile":"NORMAL"},{"id":"n1","x":4,"y":1,"tile":"NORMAL"},{"id":"n2","x":4,"y":2,"tile":"NORMAL"},{"id":"n3","x":4,"y":3,"tile":"NORMAL"},{"id":"n4","x":4,"y":4,"tile":"NORMAL"},{"id":"n5","x":4,"y":5,"tile":"BOOST"},{"id":"n6","x":4,"y":6,"tile":"NORMAL"},{"id":"n7","x":4,"y":7,"tile":"NORMAL"},{"id":"n8","x":3,"y":7,"tile":"NORMAL"},{"id":"n9","x":2,"y":7,"tile":"NORMAL"},{"id":"n10","x":2,"y":6,"tile":"BOOST"},{"id":"n11","x":2,"y":5,"tile":"NORMAL"},{"id":"n12","x":2,"y":4,"tile":"NORMAL"},{"id":"n13","x":2,"y":3,"tile":"NORMAL"},{"id":"n14","x":2,"y":2,"tile":"COIN"},{"id":"n15","x":2,"y":1,"tile":"NORMAL"},{"id":"n16","x":2,"y":0,"tile":"TRAP"},{"id":"n17","x":1,"y":0,"tile":"NORMAL"},{"id":"n18","x":0,"y":0,"tile":"COIN"},{"id":"n19","x":0,"y":1,"tile":"NORMAL"},{"id":"n20","x":0,"y":2,"tile":"NORMAL"},{"id":"n21","x":0,"y":3,"tile":"NORMAL"},{"id":"s0","x":5,"y":3,"tile":"NORMAL"},{"id":"s1","x":5,"y":4,"tile":"NORMAL"},{"id":"s2","x":5,"y":5,"tile":"NORMAL"},{"id":"s3","x":1,"y":4,"tile":"NORMAL"},{"id":"s4","x":1,"y":3,"tile":"NORMAL"},{"id":"s5","x":1,"y":2,"tile":"MYSTERY"}],"edges":[{"id":"e0","from":"n0","to":"n1","priority":0},{"id":"e1","from":"n1","to":"n2","priority":0},{"id":"e2","from":"n2","to":"n3","priority":0},{"id":"e3","from":"n3","to":"n4","priority":0},{"id":"e4","from":"n4","to":"n5","priority":0},{"id":"e5","from":"n5","to":"n6","priority":0},{"id":"e6","from":"n6","to":"n7","priority":0},{"id":"e7","from":"n7","to":"n8","priority":0},{"id":"e8","from":"n8","to":"n9","priority":0},{"id":"e9","from":"n9","to":"n10","priority":0},{"id":"e10","from":"n10","to":"n11","priority":0},{"id":"e11","from":"n11","to":"n12","priority":0},{"id":"e12","from":"n12","to":"n13","priority":0},{"id":"e13","from":"n13","to":"n14","priority":0},{"id":"e14","from":"n14","to":"n15","priority":0},{"id":"e15","from":"n15","to":"n16","priority":0},{"id":"e16","from":"n16","to":"n17","priority":0},{"id":"e17","from":"n17","to":"n18","priority":0},{"id":"e18","from":"n18","to":"n19","priority":0},{"id":"e19","from":"n19","to":"n20","priority":0},{"id":"e20","from":"n20","to":"n21","priority":0},{"id":"n3-s0","from":"n3","to":"s0","priority":1},{"id":"s0-s1","from":"s0","to":"s1","priority":1},{"id":"s1-s2","from":"s1","to":"s2","priority":1},{"id":"s2-n6","from":"s2","to":"n6","priority":1},{"id":"n12-s3","from":"n12","to":"s3","priority":1},{"id":"s3-s4","from":"s3","to":"s4","priority":1},{"id":"s4-s5","from":"s4","to":"s5","priority":1},{"id":"s5-n15","from":"s5","to":"n15","priority":1}],"tileConfig":{"boostSteps":2,"trapSteps":2,"coinValue":1,"mystery":["BOOST_1","TRAP_1","COIN_1"]}}', 1, 22, 11, 2, 44, 34, 10, 10);
INSERT INTO "adventure_stages" ("id", "worldId", "title", "description", "sortOrder", "board", "mapVersion", "maxTurns", "twoStarTurnLimit", "threeStarMinRunCoins", "firstWinGold", "firstWinXp", "repeatWinGold", "repeatWinXp") VALUES ('ice-4', 'ice', 'Cổng pha lê', 'Canh số bước ở đoạn đường cuối trước khi chạm đích.', 4, '{"id":"adventure-ice-4","version":1,"seed":501,"startNodeId":"n0","finishNodeId":"n21","nodes":[{"id":"n0","x":4,"y":0,"tile":"NORMAL"},{"id":"n1","x":4,"y":1,"tile":"NORMAL"},{"id":"n2","x":4,"y":2,"tile":"NORMAL"},{"id":"n3","x":4,"y":3,"tile":"NORMAL"},{"id":"n4","x":4,"y":4,"tile":"NORMAL"},{"id":"n5","x":4,"y":5,"tile":"NORMAL"},{"id":"n6","x":4,"y":6,"tile":"NORMAL"},{"id":"n7","x":4,"y":7,"tile":"NORMAL"},{"id":"n8","x":3,"y":7,"tile":"NORMAL"},{"id":"n9","x":2,"y":7,"tile":"NORMAL"},{"id":"n10","x":2,"y":6,"tile":"BOOST"},{"id":"n11","x":2,"y":5,"tile":"NORMAL"},{"id":"n12","x":2,"y":4,"tile":"NORMAL"},{"id":"n13","x":2,"y":3,"tile":"NORMAL"},{"id":"n14","x":2,"y":2,"tile":"COIN"},{"id":"n15","x":2,"y":1,"tile":"NORMAL"},{"id":"n16","x":2,"y":0,"tile":"BOOST"},{"id":"n17","x":1,"y":0,"tile":"NORMAL"},{"id":"n18","x":0,"y":0,"tile":"TRAP"},{"id":"n19","x":0,"y":1,"tile":"NORMAL"},{"id":"n20","x":0,"y":2,"tile":"NORMAL"},{"id":"n21","x":0,"y":3,"tile":"NORMAL"},{"id":"s0","x":5,"y":3,"tile":"NORMAL"},{"id":"s1","x":5,"y":4,"tile":"COIN"},{"id":"s2","x":5,"y":5,"tile":"NORMAL"},{"id":"s3","x":1,"y":4,"tile":"NORMAL"},{"id":"s4","x":1,"y":3,"tile":"NORMAL"},{"id":"s5","x":1,"y":2,"tile":"MYSTERY"}],"edges":[{"id":"e0","from":"n0","to":"n1","priority":0},{"id":"e1","from":"n1","to":"n2","priority":0},{"id":"e2","from":"n2","to":"n3","priority":0},{"id":"e3","from":"n3","to":"n4","priority":0},{"id":"e4","from":"n4","to":"n5","priority":0},{"id":"e5","from":"n5","to":"n6","priority":0},{"id":"e6","from":"n6","to":"n7","priority":0},{"id":"e7","from":"n7","to":"n8","priority":0},{"id":"e8","from":"n8","to":"n9","priority":0},{"id":"e9","from":"n9","to":"n10","priority":0},{"id":"e10","from":"n10","to":"n11","priority":0},{"id":"e11","from":"n11","to":"n12","priority":0},{"id":"e12","from":"n12","to":"n13","priority":0},{"id":"e13","from":"n13","to":"n14","priority":0},{"id":"e14","from":"n14","to":"n15","priority":0},{"id":"e15","from":"n15","to":"n16","priority":0},{"id":"e16","from":"n16","to":"n17","priority":0},{"id":"e17","from":"n17","to":"n18","priority":0},{"id":"e18","from":"n18","to":"n19","priority":0},{"id":"e19","from":"n19","to":"n20","priority":0},{"id":"e20","from":"n20","to":"n21","priority":0},{"id":"n3-s0","from":"n3","to":"s0","priority":1},{"id":"s0-s1","from":"s0","to":"s1","priority":1},{"id":"s1-s2","from":"s1","to":"s2","priority":1},{"id":"s2-n6","from":"s2","to":"n6","priority":1},{"id":"n12-s3","from":"n12","to":"s3","priority":1},{"id":"s3-s4","from":"s3","to":"s4","priority":1},{"id":"s4-s5","from":"s4","to":"s5","priority":1},{"id":"s5-n15","from":"s5","to":"n15","priority":1}],"tileConfig":{"boostSteps":2,"trapSteps":2,"coinValue":1,"mystery":["BOOST_1","TRAP_1","COIN_1"]}}', 1, 22, 11, 2, 46, 36, 10, 10);
INSERT INTO "adventure_stages" ("id", "worldId", "title", "description", "sortOrder", "board", "mapVersion", "maxTurns", "twoStarTurnLimit", "threeStarMinRunCoins", "firstWinGold", "firstWinXp", "repeatWinGold", "repeatWinXp") VALUES ('ice-5', 'ice', 'Đỉnh băng', 'Hoàn thành chặng cuối với đúng số bước và đủ xu.', 5, '{"id":"adventure-ice-5","version":1,"seed":658,"startNodeId":"n0","finishNodeId":"n21","nodes":[{"id":"n0","x":4,"y":0,"tile":"NORMAL"},{"id":"n1","x":4,"y":1,"tile":"NORMAL"},{"id":"n2","x":4,"y":2,"tile":"NORMAL"},{"id":"n3","x":4,"y":3,"tile":"NORMAL"},{"id":"n4","x":4,"y":4,"tile":"NORMAL"},{"id":"n5","x":4,"y":5,"tile":"NORMAL"},{"id":"n6","x":4,"y":6,"tile":"NORMAL"},{"id":"n7","x":4,"y":7,"tile":"NORMAL"},{"id":"n8","x":3,"y":7,"tile":"COIN"},{"id":"n9","x":2,"y":7,"tile":"NORMAL"},{"id":"n10","x":2,"y":6,"tile":"TRAP"},{"id":"n11","x":2,"y":5,"tile":"NORMAL"},{"id":"n12","x":2,"y":4,"tile":"NORMAL"},{"id":"n13","x":2,"y":3,"tile":"NORMAL"},{"id":"n14","x":2,"y":2,"tile":"COIN"},{"id":"n15","x":2,"y":1,"tile":"NORMAL"},{"id":"n16","x":2,"y":0,"tile":"BOOST"},{"id":"n17","x":1,"y":0,"tile":"NORMAL"},{"id":"n18","x":0,"y":0,"tile":"NORMAL"},{"id":"n19","x":0,"y":1,"tile":"NORMAL"},{"id":"n20","x":0,"y":2,"tile":"NORMAL"},{"id":"n21","x":0,"y":3,"tile":"NORMAL"},{"id":"s0","x":5,"y":3,"tile":"NORMAL"},{"id":"s1","x":5,"y":4,"tile":"BOOST"},{"id":"s2","x":5,"y":5,"tile":"NORMAL"},{"id":"s3","x":1,"y":4,"tile":"NORMAL"},{"id":"s4","x":1,"y":3,"tile":"NORMAL"},{"id":"s5","x":1,"y":2,"tile":"MYSTERY"}],"edges":[{"id":"e0","from":"n0","to":"n1","priority":0},{"id":"e1","from":"n1","to":"n2","priority":0},{"id":"e2","from":"n2","to":"n3","priority":0},{"id":"e3","from":"n3","to":"n4","priority":0},{"id":"e4","from":"n4","to":"n5","priority":0},{"id":"e5","from":"n5","to":"n6","priority":0},{"id":"e6","from":"n6","to":"n7","priority":0},{"id":"e7","from":"n7","to":"n8","priority":0},{"id":"e8","from":"n8","to":"n9","priority":0},{"id":"e9","from":"n9","to":"n10","priority":0},{"id":"e10","from":"n10","to":"n11","priority":0},{"id":"e11","from":"n11","to":"n12","priority":0},{"id":"e12","from":"n12","to":"n13","priority":0},{"id":"e13","from":"n13","to":"n14","priority":0},{"id":"e14","from":"n14","to":"n15","priority":0},{"id":"e15","from":"n15","to":"n16","priority":0},{"id":"e16","from":"n16","to":"n17","priority":0},{"id":"e17","from":"n17","to":"n18","priority":0},{"id":"e18","from":"n18","to":"n19","priority":0},{"id":"e19","from":"n19","to":"n20","priority":0},{"id":"e20","from":"n20","to":"n21","priority":0},{"id":"n3-s0","from":"n3","to":"s0","priority":1},{"id":"s0-s1","from":"s0","to":"s1","priority":1},{"id":"s1-s2","from":"s1","to":"s2","priority":1},{"id":"s2-n6","from":"s2","to":"n6","priority":1},{"id":"n12-s3","from":"n12","to":"s3","priority":1},{"id":"s3-s4","from":"s3","to":"s4","priority":1},{"id":"s4-s5","from":"s4","to":"s5","priority":1},{"id":"s5-n15","from":"s5","to":"n15","priority":1}],"tileConfig":{"boostSteps":2,"trapSteps":2,"coinValue":1,"mystery":["BOOST_1","TRAP_1","COIN_1"]}}', 1, 22, 11, 2, 50, 40, 10, 10);
