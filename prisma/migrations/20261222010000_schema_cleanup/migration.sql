-- Schema clean-up.
--
-- 1. Drop columns that are written but never read. Who saved the program, set the SMS balance, created an offer or an SMS
--    campaign is already in AuditLog with the person's name; every staff sign-in is already a Session row.
-- 2. Rename Voucher."redeemedAtId" (an outlet, not a time) to "redeemedBranchId". RENAME keeps every redemption's outlet.
-- 3. Drop the index on Customer.name: the customer search is a case-insensitive "contains" match, which a btree index
--    cannot serve, so the index only cost writes.

-- 1. Write-only columns (their foreign keys go with them)
ALTER TABLE "Program" DROP CONSTRAINT "Program_updatedById_fkey";
ALTER TABLE "Program" DROP COLUMN "updatedById";

ALTER TABLE "Offer" DROP CONSTRAINT "Offer_createdById_fkey";
ALTER TABLE "Offer" DROP COLUMN "createdById";

ALTER TABLE "SmsCampaign" DROP CONSTRAINT "SmsCampaign_createdById_fkey";
ALTER TABLE "SmsCampaign" DROP COLUMN "createdById";

ALTER TABLE "Setting" DROP COLUMN "updatedById";

ALTER TABLE "Staff" DROP COLUMN "lastLoginAt";

-- 2. A clearer name for the redemption outlet
ALTER TABLE "Voucher" RENAME COLUMN "redeemedAtId" TO "redeemedBranchId";
ALTER TABLE "Voucher" RENAME CONSTRAINT "Voucher_redeemedAtId_fkey" TO "Voucher_redeemedBranchId_fkey";

-- 3. An index no query can use
DROP INDEX "Customer_name_idx";
