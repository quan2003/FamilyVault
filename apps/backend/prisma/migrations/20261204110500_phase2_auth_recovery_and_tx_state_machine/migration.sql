-- Non-destructive backfill for any legacy Phase 1 users missing email
UPDATE "users"
SET "email" = 'legacy_' || "id" || '@familyvault.local'
WHERE "email" IS NULL;

-- AlterEnum
BEGIN;
CREATE TYPE "BlockchainSyncStatus_new" AS ENUM ('CREATED', 'SUBMITTING', 'PENDING_CONFIRMATION', 'CONFIRMED', 'FAILED', 'RECONCILIATION_REQUIRED');
ALTER TABLE "blockchain_records" ALTER COLUMN "sync_status" TYPE "BlockchainSyncStatus_new" USING (
  CASE "sync_status"::text
    WHEN 'PENDING_ONCHAIN' THEN 'PENDING_CONFIRMATION'
    WHEN 'NEEDS_RECONCILIATION' THEN 'RECONCILIATION_REQUIRED'
    ELSE "sync_status"::text
  END::"BlockchainSyncStatus_new"
);
ALTER TYPE "BlockchainSyncStatus" RENAME TO "BlockchainSyncStatus_old";
ALTER TYPE "BlockchainSyncStatus_new" RENAME TO "BlockchainSyncStatus";
DROP TYPE "public"."BlockchainSyncStatus_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "ContributionStatus_new" AS ENUM ('CREATED', 'SUBMITTING', 'PENDING_CONFIRMATION', 'CONFIRMED', 'FAILED', 'RECONCILIATION_REQUIRED');
ALTER TABLE "contributions" ALTER COLUMN "status" TYPE "ContributionStatus_new" USING (
  CASE "status"::text
    WHEN 'PENDING_ONCHAIN' THEN 'PENDING_CONFIRMATION'
    ELSE "status"::text
  END::"ContributionStatus_new"
);
ALTER TYPE "ContributionStatus" RENAME TO "ContributionStatus_old";
ALTER TYPE "ContributionStatus_new" RENAME TO "ContributionStatus";
DROP TYPE "public"."ContributionStatus_old";
COMMIT;

-- AlterTable
ALTER TABLE "contributions" ADD COLUMN "stellar_tx_hash" VARCHAR(64);

-- AlterTable
ALTER TABLE "family_vaults" ADD COLUMN "contract_version" VARCHAR(20) NOT NULL DEFAULT '2.0.0',
ADD COLUMN "description" VARCHAR(255);

-- AlterTable
ALTER TABLE "refresh_tokens" ADD COLUMN "ip_address" VARCHAR(45),
ADD COLUMN "last_used_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "users" ADD COLUMN "recovery_failed_attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "recovery_locked_until" TIMESTAMPTZ(6),
ALTER COLUMN "email" SET NOT NULL;

-- CreateTable
CREATE TABLE "recovery_codes" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "code_hash" VARCHAR(255) NOT NULL,
    "batch_id" UUID NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recovery_codes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "recovery_codes_user_id_used_at_revoked_at_idx" ON "recovery_codes"("user_id", "used_at", "revoked_at");

-- AddForeignKey
ALTER TABLE "recovery_codes" ADD CONSTRAINT "recovery_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

