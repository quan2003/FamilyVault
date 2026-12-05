#![no_std]
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, Address, BytesN,
    Env, Vec,
};

/// 1 FVND (FamilyVault Demo VND) = 1 VND simulated, with 7 Stellar Asset Contract decimals.
pub const FVND_DECIMALS: u32 = 7;
pub const BASE_UNITS_PER_FVND: i128 = 10_000_000;
/// Asia/Ho_Chi_Minh (UTC+7) offset in seconds for consistent monthly accounting epochs.
pub const VN_UTC_OFFSET_SECS: u64 = 25_200;

#[contracttype]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SubFundCategory {
    Living = 0,
    Education = 1,
    Healthcare = 2,
    Emergency = 3,
    Savings = 4,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct MemberPermissions {
    pub address: Address,
    pub can_contribute: bool,
    pub can_request_spend: bool,
    pub can_approve: bool,
    pub can_emergency_spend: bool,
    pub is_primary_contributor: bool,
    pub active: bool,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct VaultRules {
    pub per_tx_limit: i128,
    pub family_monthly_limit: i128,
    pub emergency_per_tx_limit: i128,
    pub emergency_monthly_limit: i128,
    pub large_spend_threshold: i128,
    pub approval_ttl_secs: u64,
    pub rules_version: u32,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SubFundState {
    pub category: SubFundCategory,
    pub active: bool,
    pub balance: i128,
    pub locked_pending: i128,
    pub monthly_limit: i128,
    pub spent_this_month: i128,
    pub month_epoch: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ContributionAllocation {
    pub category: SubFundCategory,
    pub amount_vnd: i128,
}

#[contracttype]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ProposalStatus {
    Pending = 0,
    Approved = 1,
    Executed = 2,
    Rejected = 3,
    Expired = 4,
    Blocked = 5,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct VaultRecord {
    pub vault_id: BytesN<32>,
    pub fvnd_asset_sac: Address,
    pub rules: VaultRules,
    pub sub_funds: Vec<SubFundState>,
    pub members: Vec<MemberPermissions>,
    pub total_balance: i128,
    pub contract_version: u32,
    pub initialized: bool,
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Vault(BytesN<32>),
    Contribution(BytesN<32>, BytesN<32>),
}

#[contractevent]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct VaultInitializedEvent {
    #[topic]
    pub vault_id: BytesN<32>,
    pub fvnd_asset_sac: Address,
}

#[contractevent]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct MembersUpdatedEvent {
    #[topic]
    pub vault_id: BytesN<32>,
}

#[contractevent]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ContributionRecordedEvent {
    #[topic]
    pub vault_id: BytesN<32>,
    #[topic]
    pub contribution_id: BytesN<32>,
    pub contributor: Address,
    pub total_vnd: i128,
    pub base_units: i128,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum ContractError {
    VaultAlreadyExists = 1,
    VaultNotFound = 2,
    UnauthorizedMember = 3,
    SelfApprovalForbidden = 4,
    DuplicateVote = 5,
    InsufficientAvailableBalance = 6,
    InvalidAmount = 7,
    InvalidAllocationSum = 8,
    ProposalNotFound = 9,
    ProposalNotPending = 10,
    ProposalExpired = 11,
    ProposalAlreadyExecuted = 12,
    EmergencyBudgetExceeded = 13,
    PrimaryContributorRequired = 14,
    SameSubFundTransfer = 15,
    ArithmeticOverflow = 16,
    InvalidVaultSetup = 17,
    InsufficientApprovers = 18,
    DuplicateContribution = 19,
    InactiveSubFund = 20,
}

/// Exact integer ceil(2 * eligible_approvers / 3) per OD-06.
pub fn compute_two_thirds_quorum(eligible_approvers: u32) -> Result<u32, ContractError> {
    if eligible_approvers == 0 {
        return Err(ContractError::InsufficientApprovers);
    }
    let doubled = eligible_approvers
        .checked_mul(2)
        .ok_or(ContractError::ArithmeticOverflow)?;
    let plus_two = doubled
        .checked_add(2)
        .ok_or(ContractError::ArithmeticOverflow)?;
    Ok(plus_two / 3)
}

/// Converts simulated VND integer amount (1 FVND = 1 VND) to 7-decimal Stellar Asset base units.
pub fn vnd_to_fvnd_base_units(vnd_amount: i128) -> Result<i128, ContractError> {
    if vnd_amount <= 0 {
        return Err(ContractError::InvalidAmount);
    }
    vnd_amount
        .checked_mul(BASE_UNITS_PER_FVND)
        .ok_or(ContractError::ArithmeticOverflow)
}

/// Converts 7-decimal Stellar Asset base units back to whole VND amount; rejects dust or non-positive values.
pub fn fvnd_base_units_to_vnd(base_units: i128) -> Result<i128, ContractError> {
    if base_units <= 0 || base_units % BASE_UNITS_PER_FVND != 0 {
        return Err(ContractError::InvalidAmount);
    }
    Ok(base_units / BASE_UNITS_PER_FVND)
}

/// Computes YYYYMM month epoch in Asia/Ho_Chi_Minh (UTC+7) using civil-from-days integer math.
pub fn month_epoch_vn(unix_timestamp_secs: u64) -> u64 {
    let vn_secs = unix_timestamp_secs.saturating_add(VN_UTC_OFFSET_SECS);
    let days = (vn_secs / 86_400) as i64;
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = (y + if m <= 2 { 1 } else { 0 }) as u64;
    year * 100 + m
}

fn validate_rules(rules: &VaultRules) -> Result<(), ContractError> {
    if rules.per_tx_limit < 0
        || rules.family_monthly_limit < 0
        || rules.emergency_per_tx_limit < 0
        || rules.emergency_monthly_limit < 0
        || rules.large_spend_threshold < 0
        || rules.approval_ttl_secs == 0
    {
        return Err(ContractError::InvalidAmount);
    }
    Ok(())
}

fn has_active_primary_contributor(members: &Vec<MemberPermissions>) -> bool {
    for m in members.iter() {
        if m.active && m.is_primary_contributor {
            return true;
        }
    }
    false
}

fn category_index(cat: SubFundCategory) -> u32 {
    match cat {
        SubFundCategory::Living => 0,
        SubFundCategory::Education => 1,
        SubFundCategory::Healthcare => 2,
        SubFundCategory::Emergency => 3,
        SubFundCategory::Savings => 4,
    }
}

#[contract]
pub struct FamilyVaultContract;

#[contractimpl]
impl FamilyVaultContract {
    /// SC-01: Initializes a new FamilyVault on Soroban with rules, 5 sub-funds, initial members, and bound FVND SAC.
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

        let mut admin_is_member = false;
        for m in members.iter() {
            if m.address == admin && m.active {
                admin_is_member = true;
                break;
            }
        }
        if !admin_is_member {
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
            contract_version: 2,
            initialized: true,
        };

        env.storage().persistent().set(&key, &record);
        VaultInitializedEvent {
            vault_id,
            fvnd_asset_sac,
        }
        .publish(&env);
        Ok(())
    }

    /// SC-02: Updates vault member list, enforcing caller authority and primary contributor retention.
    pub fn update_members(
        env: Env,
        vault_id: BytesN<32>,
        caller: Address,
        updated_members: Vec<MemberPermissions>,
    ) -> Result<(), ContractError> {
        caller.require_auth();

        let key = DataKey::Vault(vault_id.clone());
        let mut record: VaultRecord = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(ContractError::VaultNotFound)?;

        let mut caller_authorized = false;
        for m in record.members.iter() {
            if m.address == caller && m.active && m.is_primary_contributor {
                caller_authorized = true;
                break;
            }
        }
        if !caller_authorized {
            return Err(ContractError::UnauthorizedMember);
        }

        if updated_members.is_empty() || !has_active_primary_contributor(&updated_members) {
            return Err(ContractError::PrimaryContributorRequired);
        }

        record.members = updated_members;
        env.storage().persistent().set(&key, &record);
        MembersUpdatedEvent { vault_id }.publish(&env);
        Ok(())
    }

    /// SC-04 (v2.0.0): Atomically transfers real FVND SAC tokens from funding_source into the contract's custody,
    /// prevents duplicate contribution_id, verifies contributor permission and active sub-funds, and updates balances.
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

        let vault_key = DataKey::Vault(vault_id.clone());
        let mut record: VaultRecord = env
            .storage()
            .persistent()
            .get(&vault_key)
            .ok_or(ContractError::VaultNotFound)?;

        let contrib_key = DataKey::Contribution(vault_id.clone(), contribution_id.clone());
        if env.storage().persistent().has(&contrib_key) {
            return Err(ContractError::DuplicateContribution);
        }

        let mut can_contrib = false;
        for m in record.members.iter() {
            if m.address == contributor && m.active && m.can_contribute {
                can_contrib = true;
                break;
            }
        }
        if !can_contrib {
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

        // Real Stellar Asset Contract transfer into contract custody
        let token_client = token::Client::new(&env, &record.fvnd_asset_sac);
        token_client.transfer(&funding_source, &env.current_contract_address(), &base_units);

        // Apply sub-fund balance increments safely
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

        env.storage().persistent().set(&contrib_key, &true);
        env.storage().persistent().set(&vault_key, &record);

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

    /// SC-12: Read-only getter for full vault state (used by ReconciliationService).
    pub fn get_vault_state(env: Env, vault_id: BytesN<32>) -> Result<VaultRecord, ContractError> {
        let key = DataKey::Vault(vault_id);
        env.storage()
            .persistent()
            .get(&key)
            .ok_or(ContractError::VaultNotFound)
    }

    /// Reconciliation helper: returns real on-chain FVND SAC balance held by this contract in base units.
    pub fn get_contract_fvnd_balance(
        env: Env,
        vault_id: BytesN<32>,
    ) -> Result<i128, ContractError> {
        let key = DataKey::Vault(vault_id);
        let record: VaultRecord = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(ContractError::VaultNotFound)?;
        let token_client = token::Client::new(&env, &record.fvnd_asset_sac);
        Ok(token_client.balance(&env.current_contract_address()))
    }

    /// Pure on-chain helper to verify exact 2/3 integer quorum formula.
    pub fn calc_quorum(_env: Env, eligible_approvers: u32) -> Result<u32, ContractError> {
        compute_two_thirds_quorum(eligible_approvers)
    }

    /// Pure on-chain helper to convert VND amount to 7-decimal FVND SAC base units.
    pub fn convert_vnd_to_base_units(_env: Env, vnd_amount: i128) -> Result<i128, ContractError> {
        vnd_to_fvnd_base_units(vnd_amount)
    }
}

#[cfg(test)]
mod test;
