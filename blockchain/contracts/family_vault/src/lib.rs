#![no_std]
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, symbol_short, Address, BytesN, Env, Vec,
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
    pub initialized: bool,
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Vault(BytesN<32>),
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
    // Howard Hinnant's civil-from-days algorithm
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
            fvnd_asset_sac,
            rules,
            sub_funds,
            members,
            initialized: true,
        };

        env.storage().persistent().set(&key, &record);
        env.events().publish((symbol_short!("VAULT"), symbol_short!("INIT")), vault_id);
        Ok(())
    }

    /// SC-02 (Phase 1 Foundation): Updates vault member list, enforcing caller authority and primary contributor retention.
    /// Note: Phase 3 adds full multi-member 100% proposal voting before member permission mutations.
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
        env.events().publish((symbol_short!("VAULT"), symbol_short!("MEM_UPD")), vault_id);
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

