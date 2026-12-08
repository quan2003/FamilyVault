use soroban_sdk::{token, Address, BytesN, Env, IntoVal, TryFromVal, Val, Vec};

use crate::types::{
    ContractError, DataKey, MemberPermissions, SubFundCategory, SubFundState, VaultMonthlyCounters,
    VaultRecord, VaultRules, BASE_UNITS_PER_FVND, TTL_BUMP_AMOUNT, TTL_BUMP_THRESHOLD,
    VN_UTC_OFFSET_SECS,
};

pub fn bump_instance_ttl(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(TTL_BUMP_THRESHOLD, TTL_BUMP_AMOUNT);
}

pub fn save_persistent<K, V>(env: &Env, key: &K, val: &V)
where
    K: IntoVal<Env, Val>,
    V: IntoVal<Env, Val>,
{
    env.storage().persistent().set(key, val);
    env.storage()
        .persistent()
        .extend_ttl(key, TTL_BUMP_THRESHOLD, TTL_BUMP_AMOUNT);
    bump_instance_ttl(env);
}

pub fn load_vault(env: &Env, vault_id: &BytesN<32>) -> Result<VaultRecord, ContractError> {
    let key = DataKey::Vault(vault_id.clone());
    let rec = env
        .storage()
        .persistent()
        .get(&key)
        .ok_or(ContractError::VaultNotFound)?;
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_BUMP_THRESHOLD, TTL_BUMP_AMOUNT);
    Ok(rec)
}

pub fn load_persistent_opt<K, V>(env: &Env, key: &K) -> Option<V>
where
    K: IntoVal<Env, Val>,
    V: TryFromVal<Env, Val>,
{
    let val = env.storage().persistent().get(key);
    if val.is_some() {
        env.storage()
            .persistent()
            .extend_ttl(key, TTL_BUMP_THRESHOLD, TTL_BUMP_AMOUNT);
    }
    val
}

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

pub fn vnd_to_fvnd_base_units(vnd_amount: i128) -> Result<i128, ContractError> {
    if vnd_amount <= 0 {
        return Err(ContractError::InvalidAmount);
    }
    vnd_amount
        .checked_mul(BASE_UNITS_PER_FVND)
        .ok_or(ContractError::ArithmeticOverflow)
}

pub fn fvnd_base_units_to_vnd(base_units: i128) -> Result<i128, ContractError> {
    if base_units <= 0 || base_units % BASE_UNITS_PER_FVND != 0 {
        return Err(ContractError::InvalidAmount);
    }
    Ok(base_units / BASE_UNITS_PER_FVND)
}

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

pub fn validate_rules(rules: &VaultRules) -> Result<(), ContractError> {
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

pub fn has_active_primary_contributor(members: &Vec<MemberPermissions>) -> bool {
    for m in members.iter() {
        if m.active && m.is_primary_contributor {
            return true;
        }
    }
    false
}

pub fn find_member(members: &Vec<MemberPermissions>, addr: &Address) -> Option<MemberPermissions> {
    for m in members.iter() {
        if &m.address == addr {
            return Some(m);
        }
    }
    None
}

pub fn contains_address(list: &Vec<Address>, addr: &Address) -> bool {
    for item in list.iter() {
        if &item == addr {
            return true;
        }
    }
    false
}

pub fn category_index(cat: SubFundCategory) -> u32 {
    match cat {
        SubFundCategory::Living => 0,
        SubFundCategory::Education => 1,
        SubFundCategory::Healthcare => 2,
        SubFundCategory::Emergency => 3,
        SubFundCategory::Savings => 4,
    }
}

pub fn load_or_init_counters(env: &Env, vault_id: &BytesN<32>, epoch: u64) -> VaultMonthlyCounters {
    let key = DataKey::MonthlyCounters(vault_id.clone());
    let mut c: VaultMonthlyCounters =
        load_persistent_opt(env, &key).unwrap_or(VaultMonthlyCounters {
            family_spent_this_month: 0,
            family_month_epoch: epoch,
            emergency_spent_this_month: 0,
            emergency_month_epoch: epoch,
        });
    if c.family_month_epoch != epoch {
        c.family_spent_this_month = 0;
        c.family_month_epoch = epoch;
    }
    if c.emergency_month_epoch != epoch {
        c.emergency_spent_this_month = 0;
        c.emergency_month_epoch = epoch;
    }
    c
}

pub fn refresh_subfund_epoch(sf: &mut SubFundState, epoch: u64) {
    if sf.month_epoch != epoch {
        sf.spent_this_month = 0;
        sf.month_epoch = epoch;
    }
}

/// Builds eligible approver snapshot (active, can_approve, != requester) and counts contributors.
pub fn snapshot_eligible_approvers(
    env: &Env,
    members: &Vec<MemberPermissions>,
    requester: &Address,
) -> (Vec<Address>, u32) {
    let mut eligible = Vec::new(env);
    let mut contributor_approvers: u32 = 0;
    for m in members.iter() {
        if m.active && m.can_approve && &m.address != requester {
            if m.can_contribute {
                contributor_approvers = contributor_approvers.saturating_add(1);
            }
            eligible.push_back(m.address);
        }
    }
    (eligible, contributor_approvers)
}

/// Shared voter authorization check enforcing snapshot membership, active permission, no self-vote, no duplicate vote.
pub fn validate_voter(
    members: &Vec<MemberPermissions>,
    eligible_snapshot: &Vec<Address>,
    approvers: &Vec<Address>,
    rejectors: &Vec<Address>,
    requester: &Address,
    voter: &Address,
) -> Result<MemberPermissions, ContractError> {
    if voter == requester {
        return Err(ContractError::SelfApprovalForbidden);
    }
    if !contains_address(eligible_snapshot, voter) {
        return Err(ContractError::UnauthorizedMember);
    }
    let member = find_member(members, voter).ok_or(ContractError::UnauthorizedMember)?;
    if !member.active || !member.can_approve {
        return Err(ContractError::UnauthorizedMember);
    }
    if contains_address(approvers, voter) || contains_address(rejectors, voter) {
        return Err(ContractError::DuplicateVote);
    }
    Ok(member)
}

/// Checks if a pending proposal has become mathematically unapprovable after a reject vote.
pub fn is_unapprovable_after_reject(
    members: &Vec<MemberPermissions>,
    eligible_snapshot: &Vec<Address>,
    rejectors: &Vec<Address>,
    required_approvals: u32,
    requires_contributor: bool,
    has_contributor_approval: bool,
) -> bool {
    let mut remaining_possible_approvals: u32 = 0;
    let mut remaining_contributor_possible = has_contributor_approval;

    for addr in eligible_snapshot.iter() {
        if contains_address(rejectors, &addr) {
            continue;
        }
        if let Some(m) = find_member(members, &addr) {
            if m.active && m.can_approve {
                remaining_possible_approvals = remaining_possible_approvals.saturating_add(1);
                if m.can_contribute {
                    remaining_contributor_possible = true;
                }
            }
        }
    }

    if remaining_possible_approvals < required_approvals {
        return true;
    }
    if requires_contributor && !remaining_contributor_possible {
        return true;
    }
    false
}

pub fn lock_subfund_amount(
    record: &mut VaultRecord,
    cat: SubFundCategory,
    amount: i128,
) -> Result<(), ContractError> {
    let idx = category_index(cat);
    let mut sf = record
        .sub_funds
        .get(idx)
        .ok_or(ContractError::InvalidVaultSetup)?;
    if !sf.active {
        return Err(ContractError::InactiveSubFund);
    }
    let available = sf
        .balance
        .checked_sub(sf.locked_pending)
        .ok_or(ContractError::ArithmeticOverflow)?;
    if available < amount {
        return Err(ContractError::InsufficientAvailableBalance);
    }
    sf.locked_pending = sf
        .locked_pending
        .checked_add(amount)
        .ok_or(ContractError::ArithmeticOverflow)?;
    record.sub_funds.set(idx, sf);
    Ok(())
}

pub fn release_subfund_lock(
    record: &mut VaultRecord,
    cat: SubFundCategory,
    amount: i128,
) -> Result<(), ContractError> {
    let idx = category_index(cat);
    let mut sf = record
        .sub_funds
        .get(idx)
        .ok_or(ContractError::InvalidVaultSetup)?;
    if sf.locked_pending < amount {
        return Err(ContractError::InsufficientAvailableBalance);
    }
    sf.locked_pending = sf
        .locked_pending
        .checked_sub(amount)
        .ok_or(ContractError::ArithmeticOverflow)?;
    record.sub_funds.set(idx, sf);
    Ok(())
}

pub fn transfer_fvnd_from_contract(
    env: &Env,
    sac_addr: &Address,
    recipient: &Address,
    amount_vnd: i128,
) -> Result<i128, ContractError> {
    let base_units = vnd_to_fvnd_base_units(amount_vnd)?;
    let token_client = token::Client::new(env, sac_addr);
    token_client.transfer(&env.current_contract_address(), recipient, &base_units);
    Ok(base_units)
}

