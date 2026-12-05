CREATE TABLE "foundation_checks" (
    "id" SERIAL NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "foundation_checks_pkey" PRIMARY KEY ("id")
);
