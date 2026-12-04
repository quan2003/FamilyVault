#![cfg(test)]
use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    vec, Address, BytesN, Env,
};

fn default_rules() -> VaultRules {
    VaultRules {
        per_tx_limit: 500_000,
        family_monthly_limit: 10_000_000,
        emergency_per_tx_limit: 10_000_000,
        emergency_monthly_limit: 10_000_000,
        large_spend_threshold: 5_000_000,
        approval_ttl_secs: 86_400,
        rules_version: 1,
    }
}

fn sample_members(
    env: &Env,
    admin: &Address,
    mom: &Address,
) -> Vec<MemberPermissions> {
    vec![
        env,
        MemberPermissions {
            address: admin.clone(),
            can_contribute: true,
            can_request_spend: false,
            can_approve: true,
            can_emergency_spend: true,
            is_primary_contributor: true,
            active: true,
        },
        MemberPermissions {
            address: mom.clone(),
            can_contribute: false,
            can_request_spend: true,
            can_approve: true,
            can_emergency_spend: true,
            is_primary_contributor: false,
            active: true,
        },
    ]
}

#[test]
fn test_initialize_vault_success() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|li| {
        // 2026-12-04 09:00:00 UTC -> 16:00 UTC+7 -> 202612
        li.timestamp = 1_796_374_800;
    });

    let contract_id = env.register(FamilyVaultContract, ());
    let client = FamilyVaultContractClient::new(&env, &contract_id);

    let vault_id = BytesN::from_array(&env, &[1u8; 32]);
    let admin = Address::generate(&env);
    let mom = Address::generate(&env);
    let sac = Address::generate(&env);

    let active_funds = vec![&env, true, true, true, true, false];
    client.initialize_vault(
        &vault_id,
        &admin,
        &sac,
        &sample_members(&env, &admin, &mom),
        &default_rules(),
        &active_funds,
    );

    let state = client.get_vault_state(&vault_id);
    assert!(state.initialized);
    assert_eq!(state.fvnd_asset_sac, sac);
    assert_eq!(state.sub_funds.len(), 5);
    assert_eq!(state.sub_funds.get(0).unwrap().active, true);
    assert_eq!(state.sub_funds.get(4).unwrap().active, false);
    assert_eq!(state.sub_funds.get(0).unwrap().balance, 0);
    assert_eq!(state.rules.per_tx_limit, 500_000);
}

#[test]
fn test_prevent_reinitialization() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(FamilyVaultContract, ());
    let client = FamilyVaultContractClient::new(&env, &contract_id);

    let vault_id = BytesN::from_array(&env, &[2u8; 32]);
    let admin = Address::generate(&env);
    let mom = Address::generate(&env);
    let sac = Address::generate(&env);
    let members = sample_members(&env, &admin, &mom);
    let active_funds = vec![&env, true, true, true, true, true];

    client.initialize_vault(&vault_id, &admin, &sac, &members, &default_rules(), &active_funds);

    let second = client.try_initialize_vault(
        &vault_id,
        &admin,
        &sac,
        &members,
        &default_rules(),
        &active_funds,
    );
    assert_eq!(second, Err(Ok(ContractError::VaultAlreadyExists)));
}

#[test]
fn test_unauthorized_member_update_rejected() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(FamilyVaultContract, ());
    let client = FamilyVaultContractClient::new(&env, &contract_id);

    let vault_id = BytesN::from_array(&env, &[3u8; 32]);
    let admin = Address::generate(&env);
    let mom = Address::generate(&env);
    let outsider = Address::generate(&env);
    let sac = Address::generate(&env);
    let members = sample_members(&env, &admin, &mom);
    let active_funds = vec![&env, true, true, true, true, true];

    client.initialize_vault(&vault_id, &admin, &sac, &members, &default_rules(), &active_funds);

    // Non-primary member ("mom") cannot call update_members directly
    let res_mom = client.try_update_members(&vault_id, &mom, &members);
    assert_eq!(res_mom, Err(Ok(ContractError::UnauthorizedMember)));

    // Outsider cannot call update_members
    let res_outsider = client.try_update_members(&vault_id, &outsider, &members);
    assert_eq!(res_outsider, Err(Ok(ContractError::UnauthorizedMember)));

    // Primary contributor cannot remove all primary contributors
    let without_primary = vec![
        &env,
        MemberPermissions {
            address: mom.clone(),
            can_contribute: false,
            can_request_spend: true,
            can_approve: true,
            can_emergency_spend: true,
            is_primary_contributor: false,
            active: true,
        },
    ];
    let res_no_primary = client.try_update_members(&vault_id, &admin, &without_primary);
    assert_eq!(res_no_primary, Err(Ok(ContractError::PrimaryContributorRequired)));
}

#[test]
fn test_integer_two_thirds_quorum() {
    let env = Env::default();
    let contract_id = env.register(FamilyVaultContract, ());
    let client = FamilyVaultContractClient::new(&env, &contract_id);

    // OD-06 exact examples: 1->1, 2->2, 3->2, 4->3, 5->4
    assert_eq!(client.calc_quorum(&1), 1);
    assert_eq!(client.calc_quorum(&2), 2);
    assert_eq!(client.calc_quorum(&3), 2);
    assert_eq!(client.calc_quorum(&4), 3);
    assert_eq!(client.calc_quorum(&5), 4);
    assert_eq!(client.try_calc_quorum(&0), Err(Ok(ContractError::InsufficientApprovers)));
}

#[test]
fn test_asset_base_unit_conversion_and_invalid_amounts() {
    let env = Env::default();
    let contract_id = env.register(FamilyVaultContract, ());
    let client = FamilyVaultContractClient::new(&env, &contract_id);

    // 1 FVND = 10_000_000 base units (7 decimals)
    assert_eq!(client.convert_vnd_to_base_units(&1), 10_000_000);
    assert_eq!(client.convert_vnd_to_base_units(&500_000), 5_000_000_000_000);
    assert_eq!(fvnd_base_units_to_vnd(5_000_000_000_000), Ok(500_000));

    // Invalid amounts (0, negative, dust, overflow)
    assert_eq!(client.try_convert_vnd_to_base_units(&0), Err(Ok(ContractError::InvalidAmount)));
    assert_eq!(client.try_convert_vnd_to_base_units(&-100), Err(Ok(ContractError::InvalidAmount)));
    assert_eq!(fvnd_base_units_to_vnd(10_000_001), Err(ContractError::InvalidAmount));
    assert_eq!(
        client.try_convert_vnd_to_base_units(&i128::MAX),
        Err(Ok(ContractError::ArithmeticOverflow))
    );
}

#[test]
fn test_invalid_rules_and_vn_month_epoch() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(FamilyVaultContract, ());
    let client = FamilyVaultContractClient::new(&env, &contract_id);

    let vault_id = BytesN::from_array(&env, &[4u8; 32]);
    let admin = Address::generate(&env);
    let mom = Address::generate(&env);
    let sac = Address::generate(&env);
    let members = sample_members(&env, &admin, &mom);
    let active_funds = vec![&env, true, true, true, true, true];

    let mut bad_rules = default_rules();
    bad_rules.per_tx_limit = -1;
    let res = client.try_initialize_vault(&vault_id, &admin, &sac, &members, &bad_rules, &active_funds);
    assert_eq!(res, Err(Ok(ContractError::InvalidAmount)));

    // 2026-11-30 17:30:00 UTC = 2026-12-01 00:30:00 Asia/Ho_Chi_Minh -> epoch 202612
    assert_eq!(month_epoch_vn(1_796_059_800), 202612);
    // 2026-11-30 16:30:00 UTC = 2026-11-30 23:30:00 Asia/Ho_Chi_Minh -> epoch 202611
    assert_eq!(month_epoch_vn(1_796_056_200), 202611);
}

