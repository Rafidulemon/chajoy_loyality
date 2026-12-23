-- The game reward is bought with points instead of coins. Points are earned as "GameRun"."score"; this records what was spent.
CREATE TABLE "PointClaim" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "points" INTEGER NOT NULL,
    "voucherId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PointClaim_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PointClaim_voucherId_key" ON "PointClaim"("voucherId");

-- CreateIndex
CREATE INDEX "PointClaim_customerId_idx" ON "PointClaim"("customerId");

-- AddForeignKey
ALTER TABLE "PointClaim" ADD CONSTRAINT "PointClaim_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PointClaim" ADD CONSTRAINT "PointClaim_voucherId_fkey" FOREIGN KEY ("voucherId") REFERENCES "Voucher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules Prisma cannot express ---------------------------------------------------------------------------------------

ALTER TABLE "PointClaim" ADD CONSTRAINT "PointClaim_points_positive" CHECK ("points" > 0);

-- Append-only, like the ledgers (function from the invariants migration).
CREATE TRIGGER "PointClaim_append_only" BEFORE UPDATE OR DELETE ON "PointClaim"
  FOR EACH ROW EXECUTE FUNCTION "forbid_mutation"();
