-- Accounts and roles.
--
-- 1. Staff roles: OWNER becomes ADMIN (RENAME keeps every account), and BRANCH_OWNER and SUPER_ADMIN are new. A new enum
--    value cannot be used in the transaction that adds it, so nothing below refers to those two.
-- 2. A customer who opens the account themself is recorded as SELF (was APP).
-- 3. Customers get a password and an optional Google account to sign in with.
-- 4. Staff PINs become passwords. The hashes are kept, so everyone's current PIN goes on working as their password until
--    they change it. mustChangePassword marks a first password that somebody else chose.

-- 1. Staff roles, in order of access
ALTER TYPE "StaffRole" RENAME VALUE 'OWNER' TO 'ADMIN';
ALTER TYPE "StaffRole" ADD VALUE 'BRANCH_OWNER' BEFORE 'ADMIN';
ALTER TYPE "StaffRole" ADD VALUE 'SUPER_ADMIN' AFTER 'ADMIN';

-- 2. Who opened the account
ALTER TYPE "JoinChannel" RENAME VALUE 'APP' TO 'SELF';
ALTER TABLE "Customer"
  ADD CONSTRAINT "Customer_self_has_no_creator" CHECK ("joinedVia" <> 'SELF' OR ("createdById" IS NULL AND "joinedBranchId" IS NULL));

-- 3. Customer sign-in
ALTER TABLE "Customer"
  ADD COLUMN "passwordHash" TEXT,
  ADD COLUMN "passwordChangedAt" TIMESTAMPTZ(3),
  ADD COLUMN "failedLogins" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lockedUntil" TIMESTAMPTZ(3),
  ADD COLUMN "googleSub" TEXT,
  ADD CONSTRAINT "Customer_failedLogins_nonneg" CHECK ("failedLogins" >= 0);
CREATE UNIQUE INDEX "Customer_googleSub_key" ON "Customer"("googleSub");

-- 4. Staff sign-in
ALTER TABLE "Staff" RENAME COLUMN "pinHash" TO "passwordHash";
ALTER TABLE "Staff" RENAME COLUMN "pinChangedAt" TO "passwordChangedAt";
ALTER TABLE "Staff" RENAME COLUMN "failedPinAttempts" TO "failedLogins";
ALTER TABLE "Staff" RENAME CONSTRAINT "Staff_failedPinAttempts_nonneg" TO "Staff_failedLogins_nonneg";
ALTER TABLE "Staff"
  ADD COLUMN "email" TEXT,
  ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
