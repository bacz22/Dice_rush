ALTER TABLE "auth_sessions"
    ADD COLUMN "previousAccessHash" TEXT,
    ADD COLUMN "previousRefreshHash" TEXT,
    ADD COLUMN "previousLogoutExpiresAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "auth_sessions_previousAccessHash_key" ON "auth_sessions"("previousAccessHash");
CREATE UNIQUE INDEX "auth_sessions_previousRefreshHash_key" ON "auth_sessions"("previousRefreshHash");
