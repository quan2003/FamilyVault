-- CreateEnum
CREATE TYPE "LocationRegion" AS ENUM ('VN', 'OVERSEAS');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'FROZEN', 'DISABLED');

-- CreateEnum
CREATE TYPE "KeyOwnerType" AS ENUM ('USER', 'VAULT');

-- CreateEnum
CREATE TYPE "VaultStatus" AS ENUM ('ACTIVE', 'FROZEN', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "MemberStatus" AS ENUM ('ACTIVE', 'PENDING_LEAVE', 'LEFT', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED');

-- CreateEnum
CREATE TYPE "SubFundCategory" AS ENUM ('LIVING', 'EDUCATION', 'HEALTHCARE', 'EMERGENCY', 'SAVINGS');

-- CreateEnum
CREATE TYPE "ProposalType" AS ENUM ('UPDATE_LIMITS', 'UPDATE_ALLOCATION', 'UPDATE_PERMISSIONS', 'TRANSFER_PRIMARY_CONTRIBUTOR', 'CONFIRM_LEAVE_VAULT');

-- CreateEnum
CREATE TYPE "ProposalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'BLOCKED');

-- CreateEnum
CREATE TYPE "VoteDecision" AS ENUM ('APPROVE', 'REJECT');

-- CreateEnum
CREATE TYPE "CurrencyCode" AS ENUM ('JPY', 'USD', 'VND');

-- CreateEnum
CREATE TYPE "AllocationMode" AS ENUM ('DEFAULT_RATIO', 'CUSTOM');

-- CreateEnum
CREATE TYPE "SettlementMode" AS ENUM ('SIMULATED_ANCHOR_PLUS_TESTNET', 'TESTNET_ONLY');

-- CreateEnum
CREATE TYPE "ContributionStatus" AS ENUM ('PENDING_ONCHAIN', 'CONFIRMED', 'FAILED');

-- CreateEnum
CREATE TYPE "SpendType" AS ENUM ('WITHDRAWAL', 'TRANSFER', 'MERCHANT_PAYMENT');

-- CreateEnum
CREATE TYPE "ApprovalTier" AS ENUM ('AUTO_WITHIN_LIMIT', 'CONTRIBUTOR_REQUIRED', 'CONSENSUS_2_OF_3', 'EMERGENCY_AUTO', 'EMERGENCY_OVER_LIMIT');

-- CreateEnum
CREATE TYPE "SpendStatus" AS ENUM ('PENDING_APPROVAL', 'APPROVED_EXECUTING', 'CONFIRMED', 'REJECTED', 'EXPIRED', 'FAILED', 'BLOCKED');

-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('PENDING_APPROVAL', 'CONFIRMED', 'REJECTED', 'EXPIRED', 'FAILED');

-- CreateEnum
CREATE TYPE "LedgerTxType" AS ENUM ('CONTRIBUTION', 'SPEND', 'EMERGENCY_SPEND', 'TRANSFER_IN', 'TRANSFER_OUT');

-- CreateEnum
CREATE TYPE "LedgerDirection" AS ENUM ('CREDIT', 'DEBIT');

-- CreateEnum
CREATE TYPE "LedgerStatus" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED', 'EXPIRED', 'FAILED');

-- CreateEnum
CREATE TYPE "StellarNetwork" AS ENUM ('STELLAR_TESTNET');

-- CreateEnum
CREATE TYPE "BlockchainSyncStatus" AS ENUM ('PENDING_ONCHAIN', 'CONFIRMED', 'FAILED', 'NEEDS_RECONCILIATION');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "full_name" VARCHAR(120) NOT NULL,
    "phone_number" VARCHAR(20),
    "email" VARCHAR(255),
    "password_hash" VARCHAR(255) NOT NULL,
    "location_region" "LocationRegion" NOT NULL,
    "elder_large_font" BOOLEAN NOT NULL DEFAULT false,
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" VARCHAR(255) NOT NULL,
    "device_info" VARCHAR(255),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "custodial_keys" (
    "id" UUID NOT NULL,
    "owner_type" "KeyOwnerType" NOT NULL,
    "owner_id" UUID NOT NULL,
    "stellar_public_key" VARCHAR(56) NOT NULL,
    "encrypted_secret_key" TEXT NOT NULL,
    "encrypted_dek" TEXT NOT NULL,
    "iv" VARCHAR(32) NOT NULL,
    "auth_tag" VARCHAR(32) NOT NULL,
    "key_version" INTEGER NOT NULL DEFAULT 1,
    "is_funded_testnet" BOOLEAN NOT NULL DEFAULT false,
    "trustline_configured" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "custodial_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_vaults" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "stellar_vault_public_key" VARCHAR(56) NOT NULL,
    "soroban_contract_id" VARCHAR(64) NOT NULL,
    "status" "VaultStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "family_vaults_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vault_members" (
    "id" UUID NOT NULL,
    "vault_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "display_role" VARCHAR(60) NOT NULL,
    "is_primary_contributor" BOOLEAN NOT NULL DEFAULT false,
    "can_contribute" BOOLEAN NOT NULL DEFAULT false,
    "can_request_spend" BOOLEAN NOT NULL DEFAULT false,
    "can_approve" BOOLEAN NOT NULL DEFAULT false,
    "can_emergency_spend" BOOLEAN NOT NULL DEFAULT false,
    "can_manage_members" BOOLEAN NOT NULL DEFAULT false,
    "status" "MemberStatus" NOT NULL DEFAULT 'ACTIVE',
    "joined_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "left_at" TIMESTAMPTZ(6),

    CONSTRAINT "vault_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vault_invitations" (
    "id" UUID NOT NULL,
    "vault_id" UUID NOT NULL,
    "invited_by_user_id" UUID NOT NULL,
    "invite_code" VARCHAR(24) NOT NULL,
    "proposed_permissions" JSONB NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "accepted_by_user_id" UUID,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vault_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sub_funds" (
    "id" UUID NOT NULL,
    "vault_id" UUID NOT NULL,
    "category" "SubFundCategory" NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "balance_vnd" BIGINT NOT NULL DEFAULT 0,
    "locked_pending_vnd" BIGINT NOT NULL DEFAULT 0,
    "target_amount_vnd" BIGINT,
    "monthly_limit_vnd" BIGINT,
    "default_allocation_pct" SMALLINT NOT NULL,

    CONSTRAINT "sub_funds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vault_rules" (
    "id" UUID NOT NULL,
    "vault_id" UUID NOT NULL,
    "per_tx_limit_vnd" BIGINT NOT NULL DEFAULT 500000,
    "family_monthly_limit_vnd" BIGINT NOT NULL DEFAULT 10000000,
    "emergency_per_tx_limit_vnd" BIGINT NOT NULL DEFAULT 10000000,
    "emergency_monthly_limit_vnd" BIGINT NOT NULL DEFAULT 10000000,
    "large_spend_threshold_vnd" BIGINT NOT NULL DEFAULT 5000000,
    "approval_ttl_hours" INTEGER NOT NULL DEFAULT 24,
    "accounting_timezone" VARCHAR(40) NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "vault_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rule_change_proposals" (
    "id" UUID NOT NULL,
    "vault_id" UUID NOT NULL,
    "proposer_user_id" UUID NOT NULL,
    "proposal_type" "ProposalType" NOT NULL,
    "summary_text" VARCHAR(255) NOT NULL,
    "proposed_payload" JSONB NOT NULL,
    "eligible_approver_ids_snapshot" JSONB NOT NULL,
    "rules_version" INTEGER NOT NULL,
    "required_votes" INTEGER NOT NULL,
    "status" "ProposalStatus" NOT NULL DEFAULT 'PENDING',
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "resolved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rule_change_proposals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rule_change_votes" (
    "id" UUID NOT NULL,
    "proposal_id" UUID NOT NULL,
    "voter_user_id" UUID NOT NULL,
    "decision" "VoteDecision" NOT NULL,
    "reason" TEXT,
    "voted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rule_change_votes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fx_quotes" (
    "id" UUID NOT NULL,
    "source_currency" "CurrencyCode" NOT NULL,
    "target_currency" VARCHAR(10) NOT NULL DEFAULT 'VND',
    "fx_rate" DECIMAL(18,6) NOT NULL,
    "fee_amount_vnd" BIGINT NOT NULL DEFAULT 0,
    "is_simulated" BOOLEAN NOT NULL DEFAULT true,
    "quoted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fx_quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contributions" (
    "id" UUID NOT NULL,
    "vault_id" UUID NOT NULL,
    "contributor_user_id" UUID NOT NULL,
    "fx_quote_id" UUID,
    "source_currency" "CurrencyCode" NOT NULL,
    "source_amount_minor" BIGINT NOT NULL,
    "fx_rate" DECIMAL(18,6) NOT NULL,
    "fx_quote_timestamp" TIMESTAMPTZ(6) NOT NULL,
    "fee_amount_vnd" BIGINT NOT NULL DEFAULT 0,
    "credited_vnd_amount" BIGINT NOT NULL,
    "test_asset_amount_base_units" BIGINT NOT NULL,
    "allocation_mode" "AllocationMode" NOT NULL,
    "allocation_breakdown" JSONB NOT NULL,
    "settlement_mode" "SettlementMode" NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "status" "ContributionStatus" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contributions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spend_requests" (
    "id" UUID NOT NULL,
    "vault_id" UUID NOT NULL,
    "sub_fund_id" UUID NOT NULL,
    "requester_user_id" UUID NOT NULL,
    "amount_vnd" BIGINT NOT NULL,
    "purpose" VARCHAR(255) NOT NULL,
    "spend_type" "SpendType" NOT NULL DEFAULT 'MERCHANT_PAYMENT',
    "recipient_info" VARCHAR(255),
    "receipt_image_url" TEXT,
    "is_emergency" BOOLEAN NOT NULL DEFAULT false,
    "approval_tier" "ApprovalTier" NOT NULL,
    "required_approvals" INTEGER NOT NULL DEFAULT 0,
    "requires_contributor_approval" BOOLEAN NOT NULL DEFAULT false,
    "eligible_approver_ids_snapshot" JSONB NOT NULL,
    "rules_version" INTEGER NOT NULL,
    "status" "SpendStatus" NOT NULL,
    "blocked_reason" VARCHAR(255),
    "idempotency_key" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(6),
    "resolved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "spend_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spend_approvals" (
    "id" UUID NOT NULL,
    "spend_request_id" UUID NOT NULL,
    "approver_user_id" UUID NOT NULL,
    "decision" "VoteDecision" NOT NULL,
    "comment" TEXT,
    "voted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "spend_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fund_transfers" (
    "id" UUID NOT NULL,
    "vault_id" UUID NOT NULL,
    "from_sub_fund_id" UUID NOT NULL,
    "to_sub_fund_id" UUID NOT NULL,
    "requester_user_id" UUID NOT NULL,
    "amount_vnd" BIGINT NOT NULL,
    "reason" VARCHAR(255) NOT NULL,
    "status" "TransferStatus" NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fund_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transactions" (
    "id" UUID NOT NULL,
    "vault_id" UUID NOT NULL,
    "sub_fund_id" UUID,
    "actor_user_id" UUID NOT NULL,
    "tx_type" "LedgerTxType" NOT NULL,
    "direction" "LedgerDirection" NOT NULL,
    "amount_vnd" BIGINT NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "reference_type" VARCHAR(40) NOT NULL,
    "reference_id" UUID NOT NULL,
    "status" "LedgerStatus" NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blockchain_records" (
    "id" UUID NOT NULL,
    "vault_id" UUID NOT NULL,
    "transaction_id" UUID,
    "reference_type" VARCHAR(40) NOT NULL,
    "reference_id" UUID NOT NULL,
    "network" "StellarNetwork" NOT NULL DEFAULT 'STELLAR_TESTNET',
    "asset_code" VARCHAR(12) NOT NULL DEFAULT 'FVND',
    "asset_issuer" VARCHAR(56) NOT NULL,
    "test_asset_amount_base_units" BIGINT,
    "tx_hash" VARCHAR(64),
    "ledger_sequence" BIGINT,
    "soroban_contract_id" VARCHAR(64),
    "operation_name" VARCHAR(60) NOT NULL,
    "is_simulated_fiat_leg" BOOLEAN NOT NULL DEFAULT true,
    "sync_status" "BlockchainSyncStatus" NOT NULL,
    "retry_count" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "confirmed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "blockchain_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "vault_id" UUID,
    "notif_type" VARCHAR(50) NOT NULL,
    "title" VARCHAR(140) NOT NULL,
    "body" TEXT NOT NULL,
    "deep_link_route" VARCHAR(120),
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "vault_id" UUID,
    "actor_user_id" UUID,
    "action" VARCHAR(80) NOT NULL,
    "entity_type" VARCHAR(50) NOT NULL,
    "entity_id" UUID,
    "before_state" JSONB,
    "after_state" JSONB,
    "ip_address" VARCHAR(45),
    "user_agent" VARCHAR(255),
    "tx_hash" VARCHAR(64),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_number_key" ON "users"("phone_number");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_tokens_user_id_idx" ON "refresh_tokens"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "custodial_keys_stellar_public_key_key" ON "custodial_keys"("stellar_public_key");

-- CreateIndex
CREATE UNIQUE INDEX "custodial_keys_owner_type_owner_id_key" ON "custodial_keys"("owner_type", "owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "family_vaults_stellar_vault_public_key_key" ON "family_vaults"("stellar_vault_public_key");

-- CreateIndex
CREATE INDEX "vault_members_user_id_idx" ON "vault_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "vault_members_vault_id_user_id_key" ON "vault_members"("vault_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "vault_invitations_invite_code_key" ON "vault_invitations"("invite_code");

-- CreateIndex
CREATE INDEX "vault_invitations_vault_id_idx" ON "vault_invitations"("vault_id");

-- CreateIndex
CREATE UNIQUE INDEX "sub_funds_vault_id_category_key" ON "sub_funds"("vault_id", "category");

-- CreateIndex
CREATE UNIQUE INDEX "vault_rules_vault_id_key" ON "vault_rules"("vault_id");

-- CreateIndex
CREATE INDEX "rule_change_proposals_vault_id_status_idx" ON "rule_change_proposals"("vault_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "rule_change_votes_proposal_id_voter_user_id_key" ON "rule_change_votes"("proposal_id", "voter_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "contributions_idempotency_key_key" ON "contributions"("idempotency_key");

-- CreateIndex
CREATE INDEX "contributions_vault_id_created_at_idx" ON "contributions"("vault_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "spend_requests_idempotency_key_key" ON "spend_requests"("idempotency_key");

-- CreateIndex
CREATE INDEX "spend_requests_vault_id_status_created_at_idx" ON "spend_requests"("vault_id", "status", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "spend_approvals_spend_request_id_approver_user_id_key" ON "spend_approvals"("spend_request_id", "approver_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "fund_transfers_idempotency_key_key" ON "fund_transfers"("idempotency_key");

-- CreateIndex
CREATE INDEX "fund_transfers_vault_id_created_at_idx" ON "fund_transfers"("vault_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "transactions_vault_id_occurred_at_idx" ON "transactions"("vault_id", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "transactions_sub_fund_id_occurred_at_idx" ON "transactions"("sub_fund_id", "occurred_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "blockchain_records_transaction_id_key" ON "blockchain_records"("transaction_id");

-- CreateIndex
CREATE UNIQUE INDEX "blockchain_records_tx_hash_key" ON "blockchain_records"("tx_hash");

-- CreateIndex
CREATE INDEX "blockchain_records_vault_id_sync_status_idx" ON "blockchain_records"("vault_id", "sync_status");

-- CreateIndex
CREATE INDEX "notifications_user_id_is_read_created_at_idx" ON "notifications"("user_id", "is_read", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_vault_id_created_at_idx" ON "audit_logs"("vault_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_actor_user_id_created_at_idx" ON "audit_logs"("actor_user_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_vaults" ADD CONSTRAINT "family_vaults_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vault_members" ADD CONSTRAINT "vault_members_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "family_vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vault_members" ADD CONSTRAINT "vault_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vault_invitations" ADD CONSTRAINT "vault_invitations_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "family_vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vault_invitations" ADD CONSTRAINT "vault_invitations_invited_by_user_id_fkey" FOREIGN KEY ("invited_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sub_funds" ADD CONSTRAINT "sub_funds_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "family_vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vault_rules" ADD CONSTRAINT "vault_rules_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "family_vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rule_change_proposals" ADD CONSTRAINT "rule_change_proposals_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "family_vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rule_change_proposals" ADD CONSTRAINT "rule_change_proposals_proposer_user_id_fkey" FOREIGN KEY ("proposer_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rule_change_votes" ADD CONSTRAINT "rule_change_votes_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "rule_change_proposals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rule_change_votes" ADD CONSTRAINT "rule_change_votes_voter_user_id_fkey" FOREIGN KEY ("voter_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contributions" ADD CONSTRAINT "contributions_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "family_vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contributions" ADD CONSTRAINT "contributions_contributor_user_id_fkey" FOREIGN KEY ("contributor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contributions" ADD CONSTRAINT "contributions_fx_quote_id_fkey" FOREIGN KEY ("fx_quote_id") REFERENCES "fx_quotes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spend_requests" ADD CONSTRAINT "spend_requests_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "family_vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spend_requests" ADD CONSTRAINT "spend_requests_sub_fund_id_fkey" FOREIGN KEY ("sub_fund_id") REFERENCES "sub_funds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spend_requests" ADD CONSTRAINT "spend_requests_requester_user_id_fkey" FOREIGN KEY ("requester_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spend_approvals" ADD CONSTRAINT "spend_approvals_spend_request_id_fkey" FOREIGN KEY ("spend_request_id") REFERENCES "spend_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spend_approvals" ADD CONSTRAINT "spend_approvals_approver_user_id_fkey" FOREIGN KEY ("approver_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fund_transfers" ADD CONSTRAINT "fund_transfers_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "family_vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fund_transfers" ADD CONSTRAINT "fund_transfers_from_sub_fund_id_fkey" FOREIGN KEY ("from_sub_fund_id") REFERENCES "sub_funds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fund_transfers" ADD CONSTRAINT "fund_transfers_to_sub_fund_id_fkey" FOREIGN KEY ("to_sub_fund_id") REFERENCES "sub_funds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fund_transfers" ADD CONSTRAINT "fund_transfers_requester_user_id_fkey" FOREIGN KEY ("requester_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "family_vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_sub_fund_id_fkey" FOREIGN KEY ("sub_fund_id") REFERENCES "sub_funds"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blockchain_records" ADD CONSTRAINT "blockchain_records_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "family_vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blockchain_records" ADD CONSTRAINT "blockchain_records_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_vault_id_fkey" FOREIGN KEY ("vault_id") REFERENCES "family_vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ============================================================================
-- FINANCIAL INTEGRITY & RESERVATION CHECK CONSTRAINTS
-- ============================================================================

ALTER TABLE "users"
  ADD CONSTRAINT "chk_users_identifier_present"
  CHECK ("phone_number" IS NOT NULL OR "email" IS NOT NULL);

ALTER TABLE "sub_funds"
  ADD CONSTRAINT "chk_sub_funds_balance_non_negative"
  CHECK ("balance_vnd" >= 0),
  ADD CONSTRAINT "chk_sub_funds_locked_reservation_bounds"
  CHECK ("locked_pending_vnd" >= 0 AND "locked_pending_vnd" <= "balance_vnd"),
  ADD CONSTRAINT "chk_sub_funds_default_pct_range"
  CHECK ("default_allocation_pct" >= 0 AND "default_allocation_pct" <= 100),
  ADD CONSTRAINT "chk_sub_funds_monthly_limit_non_negative"
  CHECK ("monthly_limit_vnd" IS NULL OR "monthly_limit_vnd" >= 0);

ALTER TABLE "vault_rules"
  ADD CONSTRAINT "chk_vault_rules_limits_non_negative"
  CHECK (
    "per_tx_limit_vnd" >= 0 AND
    "family_monthly_limit_vnd" >= 0 AND
    "emergency_per_tx_limit_vnd" >= 0 AND
    "emergency_monthly_limit_vnd" >= 0 AND
    "large_spend_threshold_vnd" >= 0 AND
    "approval_ttl_hours" > 0
  );

ALTER TABLE "contributions"
  ADD CONSTRAINT "chk_contributions_positive_amounts"
  CHECK (
    "source_amount_minor" > 0 AND
    "fee_amount_vnd" >= 0 AND
    "credited_vnd_amount" > 0 AND
    "test_asset_amount_base_units" > 0
  );

ALTER TABLE "spend_requests"
  ADD CONSTRAINT "chk_spend_requests_positive_amount"
  CHECK ("amount_vnd" > 0);

ALTER TABLE "fund_transfers"
  ADD CONSTRAINT "chk_fund_transfers_positive_amount"
  CHECK ("amount_vnd" > 0 AND "from_sub_fund_id" <> "to_sub_fund_id");

ALTER TABLE "transactions"
  ADD CONSTRAINT "chk_transactions_positive_amount"
  CHECK ("amount_vnd" > 0);
