#![no_std]
mod helpers;
mod types;

use soroban_sdk::{contract, contractimpl, token, Address, BytesN, Env, Vec};

pub use types::*;

use helpers::{
    bump_instance_ttl, category_index, compute_two_thirds_quorum, find_member,
    fvnd_base_units_to_vnd, has_active_primary_contributor, is_unapprovable_after_reject,
    load_or_init_counters, load_persistent_opt, load_vault, lock_subfund_amount, month_epoch_vn,
    refresh_subfund_epoch, release_subfund_lock, save_persistent, snapshot_eligible_approvers,
    transfer_fvnd_from_contract, validate_rules, validate_voter, vnd_to_fvnd_base_units,
};

#[contract]
pub struct FamilyVaultContract;

#[contractimpl]
impl FamilyVaultContract {
    /// Sets one-time upgrade authority for controlled contract WASM upgrades (cannot withdraw FVND).
    pub fn set_upgrade_authority(env: Env, authority: Address) -> Result<(), ContractError> {
        authority.require_auth();
        let key = DataKey::UpgradeAuthority;
        if env.storage().persistent().has(&key) {
            return Err(ContractError::VaultAlreadyExists);
        }
        save_persistent(&env, &key, &authority);
        Ok(())
    }

    /// Controlled contract code upgrade preserving all persistent storage & FVND custody.
    pub fn upgrade_wasm(env: Env, new_wasm_hash: BytesN<32>) -> Result<(), ContractError> {
        let key = DataKey::UpgradeAuthority;
        let authority: Address =
            load_persistent_opt(&env, &key).ok_or(ContractError::UpgradeAuthorityNotSet)?;
        authority.require_auth();
        bump_instance_ttl(&env);
        env.deployer()
            .update_current_contract(soroban_sdk::ContractExecutable::Wasm(new_wasm_hash));
        Ok(())
    }

    /// SC-01 (v3.0.0): Initializes a new FamilyVault with rules, 5 sub-funds, initial members, and FVND SAC.
    pub fn initialize_vault(
        env: Env,
        vault_id: BytesN<32>,
        admin: Address,
        fvnd_asset_sac: Address,
        members: Vec<MemberPermissions>,
        rules: VaultRules,
        active_funds: Vec<bool>,
    ) -> Result<(), ContractError> {
        admin.require_auth();

        let key = DataKey::Vault(vault_id.clone());
        if env.storage().persistent().has(&key) {
            return Err(ContractError::VaultAlreadyExists);
        }

        validate_rules(&rules)?;
        if members.is_empty() || active_funds.len() != 5 {
            return Err(ContractError::InvalidVaultSetup);
        }
        if !has_active_primary_contributor(&members) {
            return Err(ContractError::PrimaryContributorRequired);
        }

        let admin_member = find_member(&members, &admin).ok_or(ContractError::UnauthorizedMember)?;
        if !admin_member.active {
            return Err(ContractError::UnauthorizedMember);
        }

        let categories = [
            SubFundCategory::Living,
            SubFundCategory::Education,
            SubFundCategory::Healthcare,
            SubFundCategory::Emergency,
            SubFundCategory::Savings,
        ];

        let epoch = month_epoch_vn(env.ledger().timestamp());
        let mut sub_funds: Vec<SubFundState> = Vec::new(&env);
        for (i, cat) in categories.iter().enumerate() {
            let is_active = active_funds.get(i as u32).unwrap_or(false);
            sub_funds.push_back(SubFundState {
                category: *cat,
                active: is_active,
                balance: 0,
                locked_pending: 0,
                monthly_limit: 0,
                spent_this_month: 0,
                month_epoch: epoch,
            });
        }

        let record = VaultRecord {
            vault_id: vault_id.clone(),
            fvnd_asset_sac: fvnd_asset_sac.clone(),
            rules,
            sub_funds,
            members,
            total_balance: 0,
            contract_version: 3,
            initialized: true,
        };

        let counters = VaultMonthlyCounters {
            family_spent_this_month: 0,
            family_month_epoch: epoch,
            emergency_spent_this_month: 0,
            emergency_month_epoch: epoch,
        };

        save_persistent(&env, &key, &record);
        save_persistent(&env, &DataKey::MonthlyCounters(vault_id.clone()), &counters);
        VaultInitializedEvent {
            vault_id,
            fvnd_asset_sac,
        }
        .publish(&env);
        Ok(())
    }

    /// SC-02: Syncs newly joined member additions while retaining primary contributor invariant.
    pub fn update_members(
        env: Env,
        vault_id: BytesN<32>,
        caller: Address,
        updated_members: Vec<MemberPermissions>,
    ) -> Result<(), ContractError> {
        caller.require_auth();
        let mut record = load_vault(&env, &vault_id)?;

        let caller_member =
            find_member(&record.members, &caller).ok_or(ContractError::UnauthorizedMember)?;
        if !caller_member.active || !caller_member.is_primary_contributor {
            return Err(ContractError::UnauthorizedMember);
        }
        if updated_members.is_empty() || !has_active_primary_contributor(&updated_members) {
            return Err(ContractError::PrimaryContributorRequired);
        }

        record.members = updated_members;
        save_persistent(&env, &DataKey::Vault(vault_id.clone()), &record);
        MembersUpdatedEvent { vault_id }.publish(&env);
        Ok(())
    }

    /// SC-04: Transfers real FVND SAC tokens into contract custody and increments active sub-funds.
    pub fn record_contribution(
        env: Env,
        vault_id: BytesN<32>,
        contribution_id: BytesN<32>,
        contributor: Address,
        funding_source: Address,
        total_vnd: i128,
        allocations: Vec<ContributionAllocation>,
    ) -> Result<(), ContractError> {
        contributor.require_auth();
        funding_source.require_auth();

        let mut record = load_vault(&env, &vault_id)?;
        let contrib_key = DataKey::Contribution(vault_id.clone(), contribution_id.clone());
        if env.storage().persistent().has(&contrib_key) {
            return Err(ContractError::DuplicateContribution);
        }

        let member =
            find_member(&record.members, &contributor).ok_or(ContractError::UnauthorizedMember)?;
        if !member.active || !member.can_contribute {
            return Err(ContractError::UnauthorizedMember);
        }

        if total_vnd <= 0 || allocations.is_empty() {
            return Err(ContractError::InvalidAmount);
        }

        let mut seen = [false; 5];
        let mut allocated_sum: i128 = 0;

        for alloc in allocations.iter() {
            if alloc.amount_vnd < 0 {
                return Err(ContractError::InvalidAmount);
            }
            let idx = category_index(alloc.category);
            if seen[idx as usize] {
                return Err(ContractError::InvalidAllocationSum);
            }
            seen[idx as usize] = true;

            let sf = record
                .sub_funds
                .get(idx)
                .ok_or(ContractError::InvalidVaultSetup)?;
            if alloc.amount_vnd > 0 && !sf.active {
                return Err(ContractError::InactiveSubFund);
            }
            allocated_sum = allocated_sum
                .checked_add(alloc.amount_vnd)
                .ok_or(ContractError::ArithmeticOverflow)?;
        }

        if allocated_sum != total_vnd {
            return Err(ContractError::InvalidAllocationSum);
        }

        let base_units = vnd_to_fvnd_base_units(total_vnd)?;
        let token_client = token::Client::new(&env, &record.fvnd_asset_sac);
        token_client.transfer(&funding_source, &env.current_contract_address(), &base_units);

        for alloc in allocations.iter() {
            if alloc.amount_vnd == 0 {
                continue;
            }
            let idx = category_index(alloc.category);
            let mut sf = record
                .sub_funds
                .get(idx)
                .ok_or(ContractError::InvalidVaultSetup)?;
            sf.balance = sf
                .balance
                .checked_add(alloc.amount_vnd)
                .ok_or(ContractError::ArithmeticOverflow)?;
            record.sub_funds.set(idx, sf);
        }

        record.total_balance = record
            .total_balance
            .checked_add(total_vnd)
            .ok_or(ContractError::ArithmeticOverflow)?;

        save_persistent(&env, &contrib_key, &true);
        save_persistent(&env, &DataKey::Vault(vault_id.clone()), &record);

        ContributionRecordedEvent {
            vault_id,
            contribution_id,
            contributor,
            total_vnd,
            base_units,
        }
        .publish(&env);
        Ok(())
    }

    /// SC-05 / SC-09: Evaluates all 4 spending tiers atomically. Executes Tier 1/4A immediately or reserves funds for Tier 2/3/4B.
    #[allow(clippy::too_many_arguments)]
    pub fn create_expense_request(
        env: Env,
        vault_id: BytesN<32>,
        request_id: BytesN<32>,
        requester: Address,
        category: SubFundCategory,
        recipient: Address,
        amount: i128,
        purpose_hash: BytesN<32>,
        is_emergency: bool,
    ) -> Result<ApprovalTier, ContractError> {
        requester.require_auth();

        if amount <= 0 {
            return Err(ContractError::InvalidAmount);
        }

        let req_key = DataKey::SpendRequest(vault_id.clone(), request_id.clone());
        if env.storage().persistent().has(&req_key) {
            return Err(ContractError::ProposalAlreadyExecuted);
        }

        let mut record = load_vault(&env, &vault_id)?;
        let req_member =
            find_member(&record.members, &requester).ok_or(ContractError::UnauthorizedMember)?;
        if !req_member.active {
            return Err(ContractError::UnauthorizedMember);
        }
        if is_emergency {
            if !req_member.can_emergency_spend {
                return Err(ContractError::EmergencySpendForbidden);
            }
            if category != SubFundCategory::Emergency {
                return Err(ContractError::NotEmergencySubFund);
            }
        } else {
            if category == SubFundCategory::Emergency && !req_member.can_emergency_spend {
                return Err(ContractError::EmergencySpendForbidden);
            }
            if !req_member.can_request_spend && !req_member.can_contribute {
                return Err(ContractError::UnauthorizedMember);
            }
        }

        let now = env.ledger().timestamp();
        let epoch = month_epoch_vn(now);
        let mut counters = load_or_init_counters(&env, &vault_id, epoch);

        let idx = category_index(category);
        let mut sf = record
            .sub_funds
            .get(idx)
            .ok_or(ContractError::InvalidVaultSetup)?;
        if !sf.active {
            return Err(ContractError::InactiveSubFund);
        }
        refresh_subfund_epoch(&mut sf, epoch);

        let available = sf
            .balance
            .checked_sub(sf.locked_pending)
            .ok_or(ContractError::ArithmeticOverflow)?;
        if available < amount {
            return Err(ContractError::InsufficientAvailableBalance);
        }

        let (tier, needs_voting, required_approvals, base_requires_contributor) = if is_emergency {
            (ApprovalTier::EmergencyAuto, false, 0u32, false)
        } else if amount >= record.rules.large_spend_threshold {
            (ApprovalTier::Consensus2Of3, true, 0u32, !req_member.can_contribute)
        } else {
            let next_family = counters
                .family_spent_this_month
                .checked_add(amount)
                .ok_or(ContractError::ArithmeticOverflow)?;
            let next_sub = sf
                .spent_this_month
                .checked_add(amount)
                .ok_or(ContractError::ArithmeticOverflow)?;
            let sub_ok = sf.monthly_limit == 0 || next_sub <= sf.monthly_limit;
            if amount <= record.rules.per_tx_limit
                && next_family <= record.rules.family_monthly_limit
                && sub_ok
            {
                (ApprovalTier::AutoWithinLimit, false, 0u32, false)
            } else {
                (ApprovalTier::ContributorRequired, true, 1u32, !req_member.can_contribute)
            }
        };

        if !needs_voting {
            // Immediate atomic disbursement for Tier 1 (AutoWithinLimit) & Tier 4A (EmergencyAuto)
            let base_units =
                transfer_fvnd_from_contract(&env, &record.fvnd_asset_sac, &recipient, amount)?;

            sf.balance = sf
                .balance
                .checked_sub(amount)
                .ok_or(ContractError::ArithmeticOverflow)?;
            sf.spent_this_month = sf
                .spent_this_month
                .checked_add(amount)
                .ok_or(ContractError::ArithmeticOverflow)?;
            record.sub_funds.set(idx, sf);
            record.total_balance = record
                .total_balance
                .checked_sub(amount)
                .ok_or(ContractError::ArithmeticOverflow)?;

            if is_emergency {
                counters.emergency_spent_this_month = counters
                    .emergency_spent_this_month
                    .checked_add(amount)
                    .ok_or(ContractError::ArithmeticOverflow)?;
            } else {
                counters.family_spent_this_month = counters
                    .family_spent_this_month
                    .checked_add(amount)
                    .ok_or(ContractError::ArithmeticOverflow)?;
            }

            let proposal = SpendProposal {
                request_id: request_id.clone(),
                vault_id: vault_id.clone(),
                category,
                requester: requester.clone(),
                recipient: recipient.clone(),
                amount,
                purpose_hash,
                is_emergency,
                tier,
                rules_version: record.rules.rules_version,
                required_approvals: 0,
                requires_contributor: false,
                eligible_approvers: Vec::new(&env),
                approvers: Vec::new(&env),
                rejectors: Vec::new(&env),
                has_contributor_approval: false,
                status: ProposalStatus::Executed,
                created_at: now,
                expires_at: now,
            };

            save_persistent(&env, &DataKey::Vault(vault_id.clone()), &record);
            save_persistent(&env, &DataKey::MonthlyCounters(vault_id.clone()), &counters);
            save_persistent(&env, &req_key, &proposal);

            ExpenseProposedEvent {
                vault_id: vault_id.clone(),
                request_id: request_id.clone(),
                requester,
                amount,
                tier,
            }
            .publish(&env);
            ExpenseExecutedEvent {
                vault_id,
                request_id,
                recipient,
                amount,
                base_units,
            }
            .publish(&env);
            return Ok(tier);
        }

        // Tier 2 / 3: snapshot eligible approvers, verify feasibility, and reserve balance
        let (eligible, contrib_count) =
            snapshot_eligible_approvers(&env, &record.members, &requester);
        if eligible.is_empty() {
            return Err(ContractError::InsufficientApprovers);
        }
        let requires_contributor = base_requires_contributor && contrib_count > 0;

        let computed_req = match tier {
            ApprovalTier::Consensus2Of3 | ApprovalTier::EmergencyOverLimit => {
                compute_two_thirds_quorum(eligible.len())?
            }
            _ => required_approvals,
        };

        sf.locked_pending = sf
            .locked_pending
            .checked_add(amount)
            .ok_or(ContractError::ArithmeticOverflow)?;
        record.sub_funds.set(idx, sf);

        let expires_at = now
            .checked_add(record.rules.approval_ttl_secs)
            .ok_or(ContractError::ArithmeticOverflow)?;

        let proposal = SpendProposal {
            request_id: request_id.clone(),
            vault_id: vault_id.clone(),
            category,
            requester: requester.clone(),
            recipient,
            amount,
            purpose_hash,
            is_emergency,
            tier,
            rules_version: record.rules.rules_version,
            required_approvals: computed_req,
            requires_contributor,
            eligible_approvers: eligible,
            approvers: Vec::new(&env),
            rejectors: Vec::new(&env),
            has_contributor_approval: false,
            status: ProposalStatus::Pending,
            created_at: now,
            expires_at,
        };

        save_persistent(&env, &DataKey::Vault(vault_id.clone()), &record);
        save_persistent(&env, &DataKey::MonthlyCounters(vault_id.clone()), &counters);
        save_persistent(&env, &req_key, &proposal);

        ExpenseProposedEvent {
            vault_id,
            request_id,
            requester,
            amount,
            tier,
        }
        .publish(&env);

        Ok(tier)
    }

    /// SC-06: Records an APPROVE vote on a pending SpendProposal; never allows self-approval or expired approval.
    pub fn approve_request(
        env: Env,
        vault_id: BytesN<32>,
        request_id: BytesN<32>,
        approver: Address,
    ) -> Result<ProposalStatus, ContractError> {
        approver.require_auth();

        let req_key = DataKey::SpendRequest(vault_id.clone(), request_id.clone());
        let mut req: SpendProposal =
            load_persistent_opt(&env, &req_key).ok_or(ContractError::ProposalNotFound)?;
        if req.status != ProposalStatus::Pending {
            return Err(ContractError::ProposalNotPending);
        }
        if env.ledger().timestamp() > req.expires_at {
            return Err(ContractError::ProposalExpired);
        }

        let record = load_vault(&env, &vault_id)?;
        let member = validate_voter(
            &record.members,
            &req.eligible_approvers,
            &req.approvers,
            &req.rejectors,
            &req.requester,
            &approver,
        )?;

        req.approvers.push_back(approver.clone());
        if member.can_contribute {
            req.has_contributor_approval = true;
        }

        if req.approvers.len() >= req.required_approvals
            && (!req.requires_contributor || req.has_contributor_approval)
        {
            req.status = ProposalStatus::Approved;
        }

        save_persistent(&env, &req_key, &req);
        ExpenseVotedEvent {
            vault_id,
            request_id,
            voter: approver,
            approved: true,
            new_status: req.status,
        }
        .publish(&env);

        Ok(req.status)
    }

    /// SC-07: Records a REJECT vote; transitions immediately to Rejected + releases reservation if quorum becomes impossible.
    pub fn reject_request(
        env: Env,
        vault_id: BytesN<32>,
        request_id: BytesN<32>,
        rejector: Address,
    ) -> Result<ProposalStatus, ContractError> {
        rejector.require_auth();

        let req_key = DataKey::SpendRequest(vault_id.clone(), request_id.clone());
        let mut req: SpendProposal =
            load_persistent_opt(&env, &req_key).ok_or(ContractError::ProposalNotFound)?;
        if req.status != ProposalStatus::Pending {
            return Err(ContractError::ProposalNotPending);
        }
        if env.ledger().timestamp() > req.expires_at {
            return Err(ContractError::ProposalExpired);
        }

        let mut record = load_vault(&env, &vault_id)?;
        validate_voter(
            &record.members,
            &req.eligible_approvers,
            &req.approvers,
            &req.rejectors,
            &req.requester,
            &rejector,
        )?;

        req.rejectors.push_back(rejector.clone());

        if is_unapprovable_after_reject(
            &record.members,
            &req.eligible_approvers,
            &req.rejectors,
            req.required_approvals,
            req.requires_contributor,
            req.has_contributor_approval,
        ) {
            req.status = ProposalStatus::Rejected;
            release_subfund_lock(&mut record, req.category, req.amount)?;
            save_persistent(&env, &DataKey::Vault(vault_id.clone()), &record);
        }

        save_persistent(&env, &req_key, &req);
        ExpenseVotedEvent {
            vault_id,
            request_id,
            voter: rejector,
            approved: false,
            new_status: req.status,
        }
        .publish(&env);

        Ok(req.status)
    }

    /// Cancels a pending SpendProposal (requester only) and releases reserved funds.
    pub fn cancel_request(
        env: Env,
        vault_id: BytesN<32>,
        request_id: BytesN<32>,
        caller: Address,
    ) -> Result<(), ContractError> {
        caller.require_auth();

        let req_key = DataKey::SpendRequest(vault_id.clone(), request_id.clone());
        let mut req: SpendProposal =
            load_persistent_opt(&env, &req_key).ok_or(ContractError::ProposalNotFound)?;
        if req.requester != caller {
            return Err(ContractError::UnauthorizedMember);
        }
        if req.status != ProposalStatus::Pending {
            return Err(ContractError::ProposalNotPending);
        }

        let mut record = load_vault(&env, &vault_id)?;
        release_subfund_lock(&mut record, req.category, req.amount)?;
        req.status = ProposalStatus::Cancelled;

        save_persistent(&env, &DataKey::Vault(vault_id.clone()), &record);
        save_persistent(&env, &req_key, &req);
        ExpenseFinalizedEvent {
            vault_id,
            request_id,
            final_status: ProposalStatus::Cancelled,
        }
        .publish(&env);
        Ok(())
    }

    /// SC-11: Permissionless expiry settlement releasing reservation once past expires_at (never auto-approves).
    pub fn expire_request(
        env: Env,
        vault_id: BytesN<32>,
        request_id: BytesN<32>,
    ) -> Result<(), ContractError> {
        let req_key = DataKey::SpendRequest(vault_id.clone(), request_id.clone());
        let mut req: SpendProposal =
            load_persistent_opt(&env, &req_key).ok_or(ContractError::ProposalNotFound)?;
        if req.status != ProposalStatus::Pending {
            return Err(ContractError::ProposalNotPending);
        }
        if env.ledger().timestamp() <= req.expires_at {
            return Err(ContractError::ProposalNotPending);
        }

        let mut record = load_vault(&env, &vault_id)?;
        release_subfund_lock(&mut record, req.category, req.amount)?;
        req.status = ProposalStatus::Expired;

        save_persistent(&env, &DataKey::Vault(vault_id.clone()), &record);
        save_persistent(&env, &req_key, &req);
        ExpenseFinalizedEvent {
            vault_id,
            request_id,
            final_status: ProposalStatus::Expired,
        }
        .publish(&env);
        Ok(())
    }

    /// SC-08: Disburses real FVND SAC tokens for an Approved SpendProposal, guarding against double execution.
    pub fn execute_expense(
        env: Env,
        vault_id: BytesN<32>,
        request_id: BytesN<32>,
    ) -> Result<(), ContractError> {
        let req_key = DataKey::SpendRequest(vault_id.clone(), request_id.clone());
        let mut req: SpendProposal =
            load_persistent_opt(&env, &req_key).ok_or(ContractError::ProposalNotFound)?;

        if req.status == ProposalStatus::Executed {
            return Err(ContractError::ProposalAlreadyExecuted);
        }
        if req.status != ProposalStatus::Approved {
            return Err(ContractError::ProposalNotPending);
        }

        let mut record = load_vault(&env, &vault_id)?;
        let now = env.ledger().timestamp();
        let epoch = month_epoch_vn(now);
        let mut counters = load_or_init_counters(&env, &vault_id, epoch);

        let idx = category_index(req.category);
        let mut sf = record
            .sub_funds
            .get(idx)
            .ok_or(ContractError::InvalidVaultSetup)?;
        refresh_subfund_epoch(&mut sf, epoch);

        if sf.balance < req.amount || sf.locked_pending < req.amount {
            return Err(ContractError::InsufficientAvailableBalance);
        }

        let base_units = transfer_fvnd_from_contract(
            &env,
            &record.fvnd_asset_sac,
            &req.recipient,
            req.amount,
        )?;

        sf.balance = sf
            .balance
            .checked_sub(req.amount)
            .ok_or(ContractError::ArithmeticOverflow)?;
        sf.locked_pending = sf
            .locked_pending
            .checked_sub(req.amount)
            .ok_or(ContractError::ArithmeticOverflow)?;
        sf.spent_this_month = sf
            .spent_this_month
            .checked_add(req.amount)
            .ok_or(ContractError::ArithmeticOverflow)?;
        record.sub_funds.set(idx, sf);

        record.total_balance = record
            .total_balance
            .checked_sub(req.amount)
            .ok_or(ContractError::ArithmeticOverflow)?;

        if req.is_emergency {
            counters.emergency_spent_this_month = counters
                .emergency_spent_this_month
                .checked_add(req.amount)
                .ok_or(ContractError::ArithmeticOverflow)?;
        } else {
            counters.family_spent_this_month = counters
                .family_spent_this_month
                .checked_add(req.amount)
                .ok_or(ContractError::ArithmeticOverflow)?;
        }

        req.status = ProposalStatus::Executed;

        save_persistent(&env, &DataKey::Vault(vault_id.clone()), &record);
        save_persistent(&env, &DataKey::MonthlyCounters(vault_id.clone()), &counters);
        save_persistent(&env, &req_key, &req);

        ExpenseExecutedEvent {
            vault_id,
            request_id,
            recipient: req.recipient,
            amount: req.amount,
            base_units,
        }
        .publish(&env);
        Ok(())
    }

    /// Proposes an internal sub-fund transfer, locking source sub-fund funds and enforcing DEC-22 consensus.
    #[allow(clippy::too_many_arguments)]
    pub fn propose_fund_transfer(
        env: Env,
        vault_id: BytesN<32>,
        transfer_id: BytesN<32>,
        requester: Address,
        from_category: SubFundCategory,
        to_category: SubFundCategory,
        amount: i128,
        reason_hash: BytesN<32>,
    ) -> Result<u32, ContractError> {
        requester.require_auth();
        if from_category == to_category {
            return Err(ContractError::SameSubFundTransfer);
        }
        if amount <= 0 {
            return Err(ContractError::InvalidAmount);
        }

        let key = DataKey::FundTransfer(vault_id.clone(), transfer_id.clone());
        if env.storage().persistent().has(&key) {
            return Err(ContractError::ProposalAlreadyExecuted);
        }

        let mut record = load_vault(&env, &vault_id)?;
        let req_member =
            find_member(&record.members, &requester).ok_or(ContractError::UnauthorizedMember)?;
        if !req_member.active
            || (!req_member.can_request_spend && !req_member.is_primary_contributor)
        {
            return Err(ContractError::UnauthorizedMember);
        }

        let to_sf = record
            .sub_funds
            .get(category_index(to_category))
            .ok_or(ContractError::InvalidVaultSetup)?;
        if !to_sf.active {
            return Err(ContractError::InactiveSubFund);
        }

        lock_subfund_amount(&mut record, from_category, amount)?;

        let (eligible, contrib_count) =
            snapshot_eligible_approvers(&env, &record.members, &requester);
        if eligible.is_empty() || contrib_count == 0 {
            return Err(ContractError::InsufficientApprovers);
        }

        let required_approvals = if amount >= record.rules.large_spend_threshold {
            compute_two_thirds_quorum(eligible.len())?
        } else {
            1
        };

        let now = env.ledger().timestamp();
        let expires_at = now
            .checked_add(record.rules.approval_ttl_secs)
            .ok_or(ContractError::ArithmeticOverflow)?;

        let proposal = FundTransferProposal {
            transfer_id: transfer_id.clone(),
            vault_id: vault_id.clone(),
            from_category,
            to_category,
            requester,
            amount,
            reason_hash,
            rules_version: record.rules.rules_version,
            required_approvals,
            requires_contributor: true,
            eligible_approvers: eligible,
            approvers: Vec::new(&env),
            rejectors: Vec::new(&env),
            has_contributor_approval: false,
            status: ProposalStatus::Pending,
            created_at: now,
            expires_at,
        };

        save_persistent(&env, &DataKey::Vault(vault_id.clone()), &record);
        save_persistent(&env, &key, &proposal);
        FundTransferProposedEvent {
            vault_id,
            transfer_id,
            amount,
        }
        .publish(&env);

        Ok(required_approvals)
    }

    pub fn approve_fund_transfer(
        env: Env,
        vault_id: BytesN<32>,
        transfer_id: BytesN<32>,
        approver: Address,
    ) -> Result<ProposalStatus, ContractError> {
        approver.require_auth();
        let key = DataKey::FundTransfer(vault_id.clone(), transfer_id);
        let mut prop: FundTransferProposal =
            load_persistent_opt(&env, &key).ok_or(ContractError::ProposalNotFound)?;
        if prop.status != ProposalStatus::Pending {
            return Err(ContractError::ProposalNotPending);
        }
        if env.ledger().timestamp() > prop.expires_at {
            return Err(ContractError::ProposalExpired);
        }

        let record = load_vault(&env, &vault_id)?;
        let member = validate_voter(
            &record.members,
            &prop.eligible_approvers,
            &prop.approvers,
            &prop.rejectors,
            &prop.requester,
            &approver,
        )?;
        prop.approvers.push_back(approver);
        if member.can_contribute {
            prop.has_contributor_approval = true;
        }
        if prop.approvers.len() >= prop.required_approvals && prop.has_contributor_approval {
            prop.status = ProposalStatus::Approved;
        }

        save_persistent(&env, &key, &prop);
        Ok(prop.status)
    }

    pub fn reject_fund_transfer(
        env: Env,
        vault_id: BytesN<32>,
        transfer_id: BytesN<32>,
        rejector: Address,
    ) -> Result<ProposalStatus, ContractError> {
        rejector.require_auth();
        let key = DataKey::FundTransfer(vault_id.clone(), transfer_id);
        let mut prop: FundTransferProposal =
            load_persistent_opt(&env, &key).ok_or(ContractError::ProposalNotFound)?;
        if prop.status != ProposalStatus::Pending {
            return Err(ContractError::ProposalNotPending);
        }
        if env.ledger().timestamp() > prop.expires_at {
            return Err(ContractError::ProposalExpired);
        }

        let mut record = load_vault(&env, &vault_id)?;
        validate_voter(
            &record.members,
            &prop.eligible_approvers,
            &prop.approvers,
            &prop.rejectors,
            &prop.requester,
            &rejector,
        )?;
        prop.rejectors.push_back(rejector);

        if is_unapprovable_after_reject(
            &record.members,
            &prop.eligible_approvers,
            &prop.rejectors,
            prop.required_approvals,
            true,
            prop.has_contributor_approval,
        ) {
            prop.status = ProposalStatus::Rejected;
            release_subfund_lock(&mut record, prop.from_category, prop.amount)?;
            save_persistent(&env, &DataKey::Vault(vault_id), &record);
        }
        save_persistent(&env, &key, &prop);
        Ok(prop.status)
    }

    pub fn cancel_fund_transfer(
        env: Env,
        vault_id: BytesN<32>,
        transfer_id: BytesN<32>,
        caller: Address,
    ) -> Result<(), ContractError> {
        caller.require_auth();
        let key = DataKey::FundTransfer(vault_id.clone(), transfer_id);
        let mut prop: FundTransferProposal =
            load_persistent_opt(&env, &key).ok_or(ContractError::ProposalNotFound)?;
        if prop.requester != caller {
            return Err(ContractError::UnauthorizedMember);
        }
        if prop.status != ProposalStatus::Pending {
            return Err(ContractError::ProposalNotPending);
        }
        let mut record = load_vault(&env, &vault_id)?;
        release_subfund_lock(&mut record, prop.from_category, prop.amount)?;
        prop.status = ProposalStatus::Cancelled;
        save_persistent(&env, &DataKey::Vault(vault_id), &record);
        save_persistent(&env, &key, &prop);
        Ok(())
    }

    pub fn expire_fund_transfer(
        env: Env,
        vault_id: BytesN<32>,
        transfer_id: BytesN<32>,
    ) -> Result<(), ContractError> {
        let key = DataKey::FundTransfer(vault_id.clone(), transfer_id);
        let mut prop: FundTransferProposal =
            load_persistent_opt(&env, &key).ok_or(ContractError::ProposalNotFound)?;
        if prop.status != ProposalStatus::Pending || env.ledger().timestamp() <= prop.expires_at {
            return Err(ContractError::ProposalNotPending);
        }
        let mut record = load_vault(&env, &vault_id)?;
        release_subfund_lock(&mut record, prop.from_category, prop.amount)?;
        prop.status = ProposalStatus::Expired;
        save_persistent(&env, &DataKey::Vault(vault_id), &record);
        save_persistent(&env, &key, &prop);
        Ok(())
    }

    /// SC-10: Executes an Approved internal sub-fund transfer, keeping total_balance strictly invariant.
    pub fn transfer_between_funds(
        env: Env,
        vault_id: BytesN<32>,
        transfer_id: BytesN<32>,
    ) -> Result<(), ContractError> {
        let key = DataKey::FundTransfer(vault_id.clone(), transfer_id.clone());
        let mut prop: FundTransferProposal =
            load_persistent_opt(&env, &key).ok_or(ContractError::ProposalNotFound)?;
        if prop.status == ProposalStatus::Executed {
            return Err(ContractError::ProposalAlreadyExecuted);
        }
        if prop.status != ProposalStatus::Approved {
            return Err(ContractError::ProposalNotPending);
        }

        let mut record = load_vault(&env, &vault_id)?;
        let from_idx = category_index(prop.from_category);
        let to_idx = category_index(prop.to_category);
        let mut from_sf = record
            .sub_funds
            .get(from_idx)
            .ok_or(ContractError::InvalidVaultSetup)?;
        let mut to_sf = record
            .sub_funds
            .get(to_idx)
            .ok_or(ContractError::InvalidVaultSetup)?;

        if !to_sf.active {
            return Err(ContractError::InactiveSubFund);
        }
        if from_sf.balance < prop.amount || from_sf.locked_pending < prop.amount {
            return Err(ContractError::InsufficientAvailableBalance);
        }

        from_sf.balance = from_sf
            .balance
            .checked_sub(prop.amount)
            .ok_or(ContractError::ArithmeticOverflow)?;
        from_sf.locked_pending = from_sf
            .locked_pending
            .checked_sub(prop.amount)
            .ok_or(ContractError::ArithmeticOverflow)?;
        to_sf.balance = to_sf
            .balance
            .checked_add(prop.amount)
            .ok_or(ContractError::ArithmeticOverflow)?;

        record.sub_funds.set(from_idx, from_sf);
        record.sub_funds.set(to_idx, to_sf);
        prop.status = ProposalStatus::Executed;

        save_persistent(&env, &DataKey::Vault(vault_id.clone()), &record);
        save_persistent(&env, &key, &prop);
        FundTransferExecutedEvent {
            vault_id,
            transfer_id,
            from_category: prop.from_category,
            to_category: prop.to_category,
            amount: prop.amount,
        }
        .publish(&env);
        Ok(())
    }

    /// SC-03 / OD-07: Proposes rules, member permissions, primary contributor, or sub-fund config changes requiring 100% approval.
    #[allow(clippy::too_many_arguments)]
    pub fn propose_rule_update(
        env: Env,
        vault_id: BytesN<32>,
        proposal_id: BytesN<32>,
        proposer: Address,
        has_rules_update: bool,
        new_rules: VaultRules,
        has_members_update: bool,
        updated_members: Vec<MemberPermissions>,
        has_active_funds_update: bool,
        updated_active_funds: Vec<bool>,
        has_monthly_limits_update: bool,
        updated_monthly_limits: Vec<i128>,
    ) -> Result<u32, ContractError> {
        proposer.require_auth();
        let key = DataKey::RuleUpdate(vault_id.clone(), proposal_id.clone());
        if env.storage().persistent().has(&key) {
            return Err(ContractError::ProposalAlreadyExecuted);
        }

        let record = load_vault(&env, &vault_id)?;
        let proposer_member =
            find_member(&record.members, &proposer).ok_or(ContractError::UnauthorizedMember)?;
        if !proposer_member.active {
            return Err(ContractError::UnauthorizedMember);
        }

        if has_rules_update {
            validate_rules(&new_rules)?;
        }
        if has_members_update
            && (updated_members.is_empty() || !has_active_primary_contributor(&updated_members))
        {
            return Err(ContractError::PrimaryContributorRequired);
        }
        if has_active_funds_update {
            if updated_active_funds.len() != 5 {
                return Err(ContractError::InvalidVaultSetup);
            }
            let mut any_active = false;
            for i in 0..5u32 {
                let target_active = updated_active_funds.get(i).unwrap_or(false);
                if target_active {
                    any_active = true;
                } else {
                    let sf = record
                        .sub_funds
                        .get(i)
                        .ok_or(ContractError::InvalidVaultSetup)?;
                    if sf.balance > 0 || sf.locked_pending > 0 {
                        return Err(ContractError::CannotDeactivateFundedSubFund);
                    }
                }
            }
            if !any_active {
                return Err(ContractError::InvalidVaultSetup);
            }
        }
        if has_monthly_limits_update {
            if updated_monthly_limits.len() != 5 {
                return Err(ContractError::InvalidVaultSetup);
            }
            for val in updated_monthly_limits.iter() {
                if val < 0 {
                    return Err(ContractError::InvalidAmount);
                }
            }
        }

        let (mut eligible, _) = snapshot_eligible_approvers(&env, &record.members, &proposer);
        if has_members_update {
            let mut filtered = Vec::new(&env);
            for addr in eligible.iter() {
                if let Some(updated_m) = find_member(&updated_members, &addr) {
                    if updated_m.active {
                        filtered.push_back(addr);
                    }
                }
            }
            eligible = filtered;
        }
        if eligible.is_empty() {
            return Err(ContractError::InsufficientApprovers);
        }
        let required_approvals = eligible.len();
        let now = env.ledger().timestamp();
        let expires_at = now
            .checked_add(record.rules.approval_ttl_secs)
            .ok_or(ContractError::ArithmeticOverflow)?;

        let proposal = RuleUpdateProposal {
            proposal_id: proposal_id.clone(),
            vault_id: vault_id.clone(),
            proposer: proposer.clone(),
            has_rules_update,
            new_rules,
            has_members_update,
            updated_members,
            has_active_funds_update,
            updated_active_funds,
            has_monthly_limits_update,
            updated_monthly_limits,
            rules_version: record.rules.rules_version,
            required_approvals,
            eligible_approvers: eligible,
            approvers: Vec::new(&env),
            rejectors: Vec::new(&env),
            status: ProposalStatus::Pending,
            created_at: now,
            expires_at,
        };

        save_persistent(&env, &key, &proposal);
        RuleUpdateProposedEvent {
            vault_id,
            proposal_id,
            proposer,
        }
        .publish(&env);
        Ok(required_approvals)
    }

    pub fn approve_rule_update(
        env: Env,
        vault_id: BytesN<32>,
        proposal_id: BytesN<32>,
        approver: Address,
    ) -> Result<ProposalStatus, ContractError> {
        approver.require_auth();
        let key = DataKey::RuleUpdate(vault_id.clone(), proposal_id);
        let mut prop: RuleUpdateProposal =
            load_persistent_opt(&env, &key).ok_or(ContractError::ProposalNotFound)?;
        if prop.status != ProposalStatus::Pending {
            return Err(ContractError::ProposalNotPending);
        }
        if env.ledger().timestamp() > prop.expires_at {
            return Err(ContractError::ProposalExpired);
        }

        let record = load_vault(&env, &vault_id)?;
        validate_voter(
            &record.members,
            &prop.eligible_approvers,
            &prop.approvers,
            &prop.rejectors,
            &prop.proposer,
            &approver,
        )?;
        prop.approvers.push_back(approver);
        if prop.approvers.len() >= prop.required_approvals {
            prop.status = ProposalStatus::Approved;
        }
        save_persistent(&env, &key, &prop);
        Ok(prop.status)
    }

    pub fn reject_rule_update(
        env: Env,
        vault_id: BytesN<32>,
        proposal_id: BytesN<32>,
        rejector: Address,
    ) -> Result<ProposalStatus, ContractError> {
        rejector.require_auth();
        let key = DataKey::RuleUpdate(vault_id.clone(), proposal_id);
        let mut prop: RuleUpdateProposal =
            load_persistent_opt(&env, &key).ok_or(ContractError::ProposalNotFound)?;
        if prop.status != ProposalStatus::Pending {
            return Err(ContractError::ProposalNotPending);
        }
        if env.ledger().timestamp() > prop.expires_at {
            return Err(ContractError::ProposalExpired);
        }

        let record = load_vault(&env, &vault_id)?;
        validate_voter(
            &record.members,
            &prop.eligible_approvers,
            &prop.approvers,
            &prop.rejectors,
            &prop.proposer,
            &rejector,
        )?;
        prop.rejectors.push_back(rejector);
        // Rule updates require 100% consensus, so any single reject renders it unapprovable immediately
        prop.status = ProposalStatus::Rejected;
        save_persistent(&env, &key, &prop);
        Ok(prop.status)
    }

    pub fn cancel_rule_update(
        env: Env,
        vault_id: BytesN<32>,
        proposal_id: BytesN<32>,
        caller: Address,
    ) -> Result<(), ContractError> {
        caller.require_auth();
        let key = DataKey::RuleUpdate(vault_id, proposal_id);
        let mut prop: RuleUpdateProposal =
            load_persistent_opt(&env, &key).ok_or(ContractError::ProposalNotFound)?;
        if prop.proposer != caller {
            return Err(ContractError::UnauthorizedMember);
        }
        if prop.status != ProposalStatus::Pending {
            return Err(ContractError::ProposalNotPending);
        }
        prop.status = ProposalStatus::Cancelled;
        save_persistent(&env, &key, &prop);
        Ok(())
    }

    pub fn expire_rule_update(
        env: Env,
        vault_id: BytesN<32>,
        proposal_id: BytesN<32>,
    ) -> Result<(), ContractError> {
        let key = DataKey::RuleUpdate(vault_id, proposal_id);
        let mut prop: RuleUpdateProposal =
            load_persistent_opt(&env, &key).ok_or(ContractError::ProposalNotFound)?;
        if prop.status != ProposalStatus::Pending || env.ledger().timestamp() <= prop.expires_at {
            return Err(ContractError::ProposalNotPending);
        }
        prop.status = ProposalStatus::Expired;
        save_persistent(&env, &key, &prop);
        Ok(())
    }

    pub fn execute_rule_update(
        env: Env,
        vault_id: BytesN<32>,
        proposal_id: BytesN<32>,
    ) -> Result<u32, ContractError> {
        let key = DataKey::RuleUpdate(vault_id.clone(), proposal_id.clone());
        let mut prop: RuleUpdateProposal =
            load_persistent_opt(&env, &key).ok_or(ContractError::ProposalNotFound)?;
        if prop.status == ProposalStatus::Executed {
            return Err(ContractError::ProposalAlreadyExecuted);
        }
        if prop.status != ProposalStatus::Approved {
            return Err(ContractError::ProposalNotPending);
        }

        let mut record = load_vault(&env, &vault_id)?;
        if prop.rules_version != record.rules.rules_version {
            return Err(ContractError::InvalidRulesVersion);
        }

        let next_version = record
            .rules
            .rules_version
            .checked_add(1)
            .ok_or(ContractError::ArithmeticOverflow)?;

        if prop.has_rules_update {
            let mut r = prop.new_rules.clone();
            validate_rules(&r)?;
            r.rules_version = next_version;
            record.rules = r;
        } else {
            record.rules.rules_version = next_version;
        }

        if prop.has_members_update {
            if prop.updated_members.is_empty()
                || !has_active_primary_contributor(&prop.updated_members)
            {
                return Err(ContractError::PrimaryContributorRequired);
            }
            record.members = prop.updated_members.clone();
        }

        if prop.has_active_funds_update {
            for i in 0..5u32 {
                let mut sf = record
                    .sub_funds
                    .get(i)
                    .ok_or(ContractError::InvalidVaultSetup)?;
                let target_active = prop.updated_active_funds.get(i).unwrap_or(false);
                if !target_active && (sf.balance > 0 || sf.locked_pending > 0) {
                    return Err(ContractError::CannotDeactivateFundedSubFund);
                }
                sf.active = target_active;
                record.sub_funds.set(i, sf);
            }
        }

        if prop.has_monthly_limits_update {
            for i in 0..5u32 {
                let mut sf = record
                    .sub_funds
                    .get(i)
                    .ok_or(ContractError::InvalidVaultSetup)?;
                sf.monthly_limit = prop.updated_monthly_limits.get(i).unwrap_or(0);
                record.sub_funds.set(i, sf);
            }
        }

        prop.status = ProposalStatus::Executed;
        save_persistent(&env, &DataKey::Vault(vault_id.clone()), &record);
        save_persistent(&env, &key, &prop);

        RuleUpdateExecutedEvent {
            vault_id,
            proposal_id,
            new_rules_version: next_version,
        }
        .publish(&env);
        Ok(next_version)
    }

    // ========================================================================
    // Read-Only Getters & Utility Helpers
    // ========================================================================

    pub fn get_vault_state(env: Env, vault_id: BytesN<32>) -> Result<VaultRecord, ContractError> {
        load_vault(&env, &vault_id)
    }

    pub fn get_monthly_counters(
        env: Env,
        vault_id: BytesN<32>,
    ) -> Result<VaultMonthlyCounters, ContractError> {
        let _ = load_vault(&env, &vault_id)?;
        let epoch = month_epoch_vn(env.ledger().timestamp());
        Ok(load_or_init_counters(&env, &vault_id, epoch))
    }

    pub fn get_spend_request(
        env: Env,
        vault_id: BytesN<32>,
        request_id: BytesN<32>,
    ) -> Result<SpendProposal, ContractError> {
        load_persistent_opt(&env, &DataKey::SpendRequest(vault_id, request_id))
            .ok_or(ContractError::ProposalNotFound)
    }

    pub fn get_fund_transfer(
        env: Env,
        vault_id: BytesN<32>,
        transfer_id: BytesN<32>,
    ) -> Result<FundTransferProposal, ContractError> {
        load_persistent_opt(&env, &DataKey::FundTransfer(vault_id, transfer_id))
            .ok_or(ContractError::ProposalNotFound)
    }

    pub fn get_rule_update(
        env: Env,
        vault_id: BytesN<32>,
        proposal_id: BytesN<32>,
    ) -> Result<RuleUpdateProposal, ContractError> {
        load_persistent_opt(&env, &DataKey::RuleUpdate(vault_id, proposal_id))
            .ok_or(ContractError::ProposalNotFound)
    }

    pub fn get_contract_fvnd_balance(
        env: Env,
        vault_id: BytesN<32>,
    ) -> Result<i128, ContractError> {
        let record = load_vault(&env, &vault_id)?;
        let token_client = token::Client::new(&env, &record.fvnd_asset_sac);
        Ok(token_client.balance(&env.current_contract_address()))
    }

    pub fn renew_vault_ttl(env: Env, vault_id: BytesN<32>) -> Result<(), ContractError> {
        let _ = load_vault(&env, &vault_id)?;
        let _ = load_persistent_opt::<_, VaultMonthlyCounters>(
            &env,
            &DataKey::MonthlyCounters(vault_id),
        );
        bump_instance_ttl(&env);
        Ok(())
    }

    pub fn calc_quorum(_env: Env, eligible_approvers: u32) -> Result<u32, ContractError> {
        compute_two_thirds_quorum(eligible_approvers)
    }

    pub fn convert_vnd_to_base_units(_env: Env, vnd_amount: i128) -> Result<i128, ContractError> {
        vnd_to_fvnd_base_units(vnd_amount)
    }

    pub fn convert_base_units_to_vnd(_env: Env, base_units: i128) -> Result<i128, ContractError> {
        fvnd_base_units_to_vnd(base_units)
    }
}

#[cfg(test)]
mod test;
