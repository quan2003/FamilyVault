-- FamilyVault Phase 3: Financial Management, Approval Engine & Stellar Deployment Registry
-- Strictly non-destructive: preserves all existing vaults, members, balances & Testnet keys.

ALTER TYPE "ProposalType" ADD VALUE IF NOT EXISTS 'TOGGLE_SUBFUND';
ALTER TYPE "ProposalStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';
ALTER TYPE "SpendStatus" ADD VALUE IF NOT EXISTS 'APPROVED';
ALTER TYPE "SpendStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';
ALTER TYPE "TransferStatus" ADD VALUE IF NOT EXISTS 'APPROVED';
ALTER TYPE "TransferStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';
ALTER TYPE "LedgerStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';

CREATE TYPE "FinancialExecutionStatus" AS ENUM (
  'NOT_STARTED',
  'RESERVED',
  'SUBMITTING',
  'PENDING_CONFIRMATION',
  'CONFIRMED',
  'FAILED',
  'RECONCILIATION_REQUIRED'
);

CREATE TYPE "VaultBackingType" AS ENUM (
  'ONCHAIN_FVND_BACKED',
  'SIMULATED_OFFCHAIN_DEMO'
);

-- 1. Track vault backing type (distinguish simulated seed vault from real FVND-backed Testnet vaults)
ALTER TABLE "family_vaults"
  ADD COLUMN IF NOT EXISTS "backing_type" "VaultBackingType" NOT NULL DEFAULT 'ONCHAIN_FVND_BACKED';

ALTER TABLE "family_vaults"
  ALTER COLUMN "contract_version" SET DEFAULT '3.0.0';

UPDATE "family_vaults"
SET "backing_type" = 'SIMULATED_OFFCHAIN_DEMO'
WHERE "soroban_contract_id" = 'CDEMO_PHASE1_CONTRACT_PLACEHOLDER';

-- 2. Vault attachments (local storage adapter metadata with vault isolation)
CREATE TABLE IF NOT EXISTS "vault_attachments" (
  "id" UUID NOT NULL,
  "vault_id" UUID NOT NULL,
  "uploaded_by_user_id" UUID NOT NULL,
  "original_filename" VARCHAR(255) NOT NULL,
  "stored_filename" VARCHAR(255) NOT NULL,
  "mime_type" VARCHAR(100) NOT NULL,
  "size_bytes" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "vault_attachments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vault_attachments_stored_filename_key" UNIQUE ("stored_filename"),
  CONSTRAINT "vault_attachments_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "family_vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "vault_attachments_uploaded_by_user_id_fkey" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "vault_attachments_vault_id_idx" ON "vault_attachments"("vault_id");

-- 3. Extend spend_requests with Phase 3 execution state, recipient address, description & attachment FK
ALTER TABLE "spend_requests"
  ADD COLUMN IF NOT EXISTS "description" TEXT,
  ADD COLUMN IF NOT EXISTS "recipient_stellar_address" VARCHAR(56),
  ADD COLUMN IF NOT EXISTS "attachment_id" UUID,
  ADD COLUMN IF NOT EXISTS "execution_status" "FinancialExecutionStatus" NOT NULL DEFAULT 'NOT_STARTED',
  ADD COLUMN IF NOT EXISTS "stellar_tx_hash" VARCHAR(64),
  ADD COLUMN IF NOT EXISTS "executed_at" TIMESTAMPTZ(6);

ALTER TABLE "spend_requests"
  ADD CONSTRAINT "spend_requests_attachment_id_fkey"
  FOREIGN KEY ("attachment_id") REFERENCES "vault_attachments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 4. Extend rule_change_proposals with execution status & tx hash
ALTER TABLE "rule_change_proposals"
  ADD COLUMN IF NOT EXISTS "execution_status" "FinancialExecutionStatus" NOT NULL DEFAULT 'NOT_STARTED',
  ADD COLUMN IF NOT EXISTS "stellar_tx_hash" VARCHAR(64);

-- 5. Extend fund_transfers with consensus snapshot, reservation status & fund_transfer_votes
ALTER TABLE "fund_transfers"
  ADD COLUMN IF NOT EXISTS "required_approvals" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "requires_contributor_approval" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "eligible_approver_ids_snapshot" JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS "rules_version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "execution_status" "FinancialExecutionStatus" NOT NULL DEFAULT 'RESERVED',
  ADD COLUMN IF NOT EXISTS "stellar_tx_hash" VARCHAR(64),
  ADD COLUMN IF NOT EXISTS "resolved_at" TIMESTAMPTZ(6);

CREATE TABLE IF NOT EXISTS "fund_transfer_votes" (
  "id" UUID NOT NULL,
  "transfer_id" UUID NOT NULL,
  "voter_user_id" UUID NOT NULL,
  "decision" "VoteDecision" NOT NULL,
  "comment" TEXT,
  "voted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fund_transfer_votes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fund_transfer_votes_transfer_id_voter_user_id_key" UNIQUE ("transfer_id", "voter_user_id"),
  CONSTRAINT "fund_transfer_votes_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "fund_transfers"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "fund_transfer_votes_voter_user_id_fkey" FOREIGN KEY ("voter_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- 6. Stellar Deployment Registry table
CREATE TABLE IF NOT EXISTS "contract_deployments" (
  "id" UUID NOT NULL,
  "network" "StellarNetwork" NOT NULL DEFAULT 'STELLAR_TESTNET',
  "contract_name" VARCHAR(80) NOT NULL,
  "version" VARCHAR(20) NOT NULL,
  "contract_id" VARCHAR(64) NOT NULL,
  "asset_code" VARCHAR(12) NOT NULL DEFAULT 'FVND',
  "asset_issuer" VARCHAR(56) NOT NULL,
  "sac_contract_id" VARCHAR(64) NOT NULL,
  "deploy_tx_hash" VARCHAR(64),
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "deployed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "contract_deployments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "contract_deployments_contract_id_key" UNIQUE ("contract_id")
);

-- 7. Database-level financial integrity CHECK constraints (idempotent add if not exists)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_sub_funds_non_negative') THEN
    ALTER TABLE "sub_funds" ADD CONSTRAINT "chk_sub_funds_non_negative"
      CHECK ("balance_vnd" >= 0 AND "locked_pending_vnd" >= 0 AND "balance_vnd" >= "locked_pending_vnd");
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_spend_requests_positive_amount') THEN
    ALTER TABLE "spend_requests" ADD CONSTRAINT "chk_spend_requests_positive_amount"
      CHECK ("amount_vnd" > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_fund_transfers_valid') THEN
    ALTER TABLE "fund_transfers" ADD CONSTRAINT "chk_fund_transfers_valid"
      CHECK ("amount_vnd" > 0 AND "from_sub_fund_id" <> "to_sub_fund_id");
  END IF;
END $$;

