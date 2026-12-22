-- CreateEnum
CREATE TYPE "CoinKind" AS ENUM ('RUN', 'AD', 'MISS', 'CLAIM');

-- AlterEnum
ALTER TYPE "VoucherSource" ADD VALUE 'GAME';

-- CreateTable
CREATE TABLE "Ad" (
    "id" UUID NOT NULL,
    "titleBn" TEXT NOT NULL,
    "titleEn" TEXT NOT NULL,
    "bodyBn" TEXT NOT NULL,
    "bodyEn" TEXT NOT NULL,
    "bg" TEXT NOT NULL,
    "fg" TEXT NOT NULL,
    "image" BYTEA,
    "imageType" TEXT,
    "durationSec" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "startsAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" TIMESTAMPTZ(3),
    "deletedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Ad_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameRun" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMPTZ(3),
    "reported" INTEGER NOT NULL DEFAULT 0,
    "coins" INTEGER NOT NULL DEFAULT 0,
    "missed" INTEGER NOT NULL DEFAULT 0,
    "distance" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "GameRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdView" (
    "id" UUID NOT NULL,
    "adId" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "AdView_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CoinEntry" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "kind" "CoinKind" NOT NULL,
    "runId" UUID,
    "adViewId" UUID,
    "voucherId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoinEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Ad_active_deletedAt_idx" ON "Ad"("active", "deletedAt");

-- CreateIndex
CREATE INDEX "GameRun_customerId_startedAt_idx" ON "GameRun"("customerId", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "GameRun_startedAt_idx" ON "GameRun"("startedAt" DESC);

-- CreateIndex
CREATE INDEX "AdView_adId_startedAt_idx" ON "AdView"("adId", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "AdView_runId_idx" ON "AdView"("runId");

-- CreateIndex
CREATE INDEX "AdView_customerId_startedAt_idx" ON "AdView"("customerId", "startedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "CoinEntry_adViewId_key" ON "CoinEntry"("adViewId");

-- CreateIndex
CREATE UNIQUE INDEX "CoinEntry_voucherId_key" ON "CoinEntry"("voucherId");

-- CreateIndex
CREATE INDEX "CoinEntry_customerId_createdAt_idx" ON "CoinEntry"("customerId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "CoinEntry_kind_createdAt_idx" ON "CoinEntry"("kind", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "GameRun" ADD CONSTRAINT "GameRun_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdView" ADD CONSTRAINT "AdView_adId_fkey" FOREIGN KEY ("adId") REFERENCES "Ad"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdView" ADD CONSTRAINT "AdView_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdView" ADD CONSTRAINT "AdView_runId_fkey" FOREIGN KEY ("runId") REFERENCES "GameRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoinEntry" ADD CONSTRAINT "CoinEntry_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoinEntry" ADD CONSTRAINT "CoinEntry_runId_fkey" FOREIGN KEY ("runId") REFERENCES "GameRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoinEntry" ADD CONSTRAINT "CoinEntry_adViewId_fkey" FOREIGN KEY ("adViewId") REFERENCES "AdView"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoinEntry" ADD CONSTRAINT "CoinEntry_voucherId_fkey" FOREIGN KEY ("voucherId") REFERENCES "Voucher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma cannot express ---------------------------------------------------------------------------------------

ALTER TABLE "Ad"
  ADD CONSTRAINT "Ad_duration_range" CHECK ("durationSec" BETWEEN 3 AND 60),
  ADD CONSTRAINT "Ad_image_has_type" CHECK (("image" IS NULL) = ("imageType" IS NULL)),
  ADD CONSTRAINT "Ad_image_small" CHECK ("image" IS NULL OR octet_length("image") <= 409600),
  ADD CONSTRAINT "Ad_ends_after_start" CHECK ("endsAt" IS NULL OR "endsAt" > "startsAt");

ALTER TABLE "GameRun"
  ADD CONSTRAINT "GameRun_counters_nonneg" CHECK ("reported" >= 0 AND "coins" >= 0 AND "missed" >= 0 AND "distance" >= 0),
  ADD CONSTRAINT "GameRun_credit_within_report" CHECK ("coins" <= "reported"),
  ADD CONSTRAINT "GameRun_finishes_after_start" CHECK ("finishedAt" IS NULL OR "finishedAt" >= "startedAt");

ALTER TABLE "AdView"
  ADD CONSTRAINT "AdView_completes_after_start" CHECK ("completedAt" IS NULL OR "completedAt" >= "startedAt");

-- Each kind of coin entry carries what it is about, with the right sign.
ALTER TABLE "CoinEntry"
  ADD CONSTRAINT "CoinEntry_amount_nonzero" CHECK ("amount" <> 0),
  ADD CONSTRAINT "CoinEntry_run_shape" CHECK ("kind" <> 'RUN' OR ("amount" > 0 AND "runId" IS NOT NULL)),
  ADD CONSTRAINT "CoinEntry_ad_shape" CHECK ("kind" <> 'AD' OR ("amount" > 0 AND "adViewId" IS NOT NULL AND "runId" IS NOT NULL)),
  ADD CONSTRAINT "CoinEntry_miss_shape" CHECK ("kind" <> 'MISS' OR ("amount" < 0 AND "runId" IS NOT NULL)),
  ADD CONSTRAINT "CoinEntry_claim_shape" CHECK ("kind" <> 'CLAIM' OR ("amount" < 0 AND "voucherId" IS NOT NULL));

-- The coin ledger is append-only, like the stamp ledger (function from the invariants migration).
CREATE TRIGGER "CoinEntry_append_only" BEFORE UPDATE OR DELETE ON "CoinEntry"
  FOR EACH ROW EXECUTE FUNCTION "forbid_mutation"();
