ALTER TABLE "wallets" ADD COLUMN "vip" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "shop_action_receipts" (
  "playerId" TEXT NOT NULL,
  "requestId" UUID NOT NULL,
  "actionKey" TEXT NOT NULL,
  "fingerprint" TEXT NOT NULL,
  "receipt" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shop_action_receipts_pkey" PRIMARY KEY ("playerId", "requestId"),
  CONSTRAINT "shop_action_receipts_playerId_fkey"
    FOREIGN KEY ("playerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "shop_action_receipts_playerId_actionKey_createdAt_idx"
  ON "shop_action_receipts"("playerId", "actionKey", "createdAt");
