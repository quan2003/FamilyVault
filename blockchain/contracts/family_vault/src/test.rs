#![cfg(test)]
use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::StellarAssetClient,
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

fn sample_members(env: &Env, admin: &Address, mom: &Address) -> Vec<MemberPermissions> {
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

fn setup_fvnd_sac<'a>(
    env: &'a Env,
    issuer: &Address,
) -> (Address, StellarAssetClient<'a>, token::Client<'a>) {
    let sac = env.register_stellar_asset_contract_v2(issuer.clone());
    let sac_addr = sac.address();
    let admin_client = StellarAssetClient::new(env, &sac_addr);
    let token_client = token::Client::new(env, &sac_addr);
    (sac_addr, admin_client, token_client)
}

#[test]
fn test_initialize_vault_success() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|li| {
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
    assert_eq!(state.contract_version, 2);
    assert_eq!(state.total_balance, 0);
    assert_eq!(state.fvnd_asset_sac, sac);
    assert_eq!(state.sub_funds.len(), 5);
    assert_eq!(state.sub_funds.get(0).unwrap().active, true);
    assert_eq!(state.sub_funds.get(4).unwrap().active, false);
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

    assert_eq!(
        client.try_update_members(&vault_id, &mom, &members),
        Err(Ok(ContractError::UnauthorizedMember))
    );
    assert_eq!(
        client.try_update_members(&vault_id, &outsider, &members),
        Err(Ok(ContractError::UnauthorizedMember))
    );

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
    assert_eq!(
        client.try_update_members(&vault_id, &admin, &without_primary),
        Err(Ok(ContractError::PrimaryContributorRequired))
    );
}

#[test]
fn test_record_contribution_transfers_fvnd_sac_and_prevents_duplicates() {
    let env = Env::default();
    env.mock_all_auths();

    let issuer = Address::generate(&env);
    let distributor = Address::generate(&env);
    let admin = Address::generate(&env);
    let mom = Address::generate(&env);
    let (sac_addr, sac_admin, sac_token) = setup_fvnd_sac(&env, &issuer);

    // Mint 10,000,000 FVND (in 7-decimal base units) to distributor
    sac_admin.mint(&distributor, &(10_000_000i128 * BASE_UNITS_PER_FVND));

    let contract_id = env.register(FamilyVaultContract, ());
    let client = FamilyVaultContractClient::new(&env, &contract_id);

    let vault_id = BytesN::from_array(&env, &[10u8; 32]);
    let active_funds = vec![&env, true, true, true, true, false]; // Savings inactive
    client.initialize_vault(
        &vault_id,
        &admin,
        &sac_addr,
        &sample_members(&env, &admin, &mom),
        &default_rules(),
        &active_funds,
    );

    let contrib_id = BytesN::from_array(&env, &[20u8; 32]);
    let allocations = vec![
        &env,
        ContributionAllocation {
            category: SubFundCategory::Living,
            amount_vnd: 1_050_000,
        },
        ContributionAllocation {
            category: SubFundCategory::Education,
            amount_vnd: 1_050_000,
        },
        ContributionAllocation {
            category: SubFundCategory::Healthcare,
            amount_vnd: 1_470_000,
        },
        ContributionAllocation {
            category: SubFundCategory::Emergency,
            amount_vnd: 630_000,
        },
    ];

    client.record_contribution(
        &vault_id,
        &contrib_id,
        &admin,
        &distributor,
        &4_200_000,
        &allocations,
    );

    // Verify real SAC token balance moved into contract custody
    assert_eq!(
        sac_token.balance(&contract_id),
        4_200_000i128 * BASE_UNITS_PER_FVND
    );
    assert_eq!(
        client.get_contract_fvnd_balance(&vault_id),
        4_200_000i128 * BASE_UNITS_PER_FVND
    );
    assert_eq!(
        sac_token.balance(&distributor),
        5_800_000i128 * BASE_UNITS_PER_FVND
    );

    // Verify on-chain sub-fund balances match total_balance
    let state = client.get_vault_state(&vault_id);
    assert_eq!(state.total_balance, 4_200_000);
    assert_eq!(state.sub_funds.get(0).unwrap().balance, 1_050_000);
    assert_eq!(state.sub_funds.get(1).unwrap().balance, 1_050_000);
    assert_eq!(state.sub_funds.get(2).unwrap().balance, 1_470_000);
    assert_eq!(state.sub_funds.get(3).unwrap().balance, 630_000);

    // Duplicate contribution_id rejected
    let dup = client.try_record_contribution(
        &vault_id,
        &contrib_id,
        &admin,
        &distributor,
        &4_200_000,
        &allocations,
    );
    assert_eq!(dup, Err(Ok(ContractError::DuplicateContribution)));

    // Unauthorized member (mom has can_contribute=false) rejected
    let contrib_id_2 = BytesN::from_array(&env, &[21u8; 32]);
    let unauth = client.try_record_contribution(
        &vault_id,
        &contrib_id_2,
        &mom,
        &distributor,
        &4_200_000,
        &allocations,
    );
    assert_eq!(unauth, Err(Ok(ContractError::UnauthorizedMember)));

    // Inactive sub-fund (Savings = false) rejected
    let contrib_id_3 = BytesN::from_array(&env, &[22u8; 32]);
    let bad_inactive = vec![
        &env,
        ContributionAllocation {
            category: SubFundCategory::Savings,
            amount_vnd: 100_000,
        },
    ];
    assert_eq!(
        client.try_record_contribution(
            &vault_id,
            &contrib_id_3,
            &admin,
            &distributor,
            &100_000,
            &bad_inactive,
        ),
        Err(Ok(ContractError::InactiveSubFund))
    );

    // Mismatched allocation sum rejected
    let contrib_id_4 = BytesN::from_array(&env, &[23u8; 32]);
    let bad_sum = vec![
        &env,
        ContributionAllocation {
            category: SubFundCategory::Living,
            amount_vnd: 100_000,
        },
    ];
    assert_eq!(
        client.try_record_contribution(
            &vault_id,
            &contrib_id_4,
            &admin,
            &distributor,
            &200_000,
            &bad_sum,
        ),
        Err(Ok(ContractError::InvalidAllocationSum))
    );
}

#[test]
fn test_integer_two_thirds_quorum() {
    let env = Env::default();
    let contract_id = env.register(FamilyVaultContract, ());
    let client = FamilyVaultContractClient::new(&env, &contract_id);

    assert_eq!(client.calc_quorum(&1), 1);
    assert_eq!(client.calc_quorum(&2), 2);
    assert_eq!(client.calc_quorum(&3), 2);
    assert_eq!(client.calc_quorum(&4), 3);
    assert_eq!(client.calc_quorum(&5), 4);
    assert_eq!(
        client.try_calc_quorum(&0),
        Err(Ok(ContractError::InsufficientApprovers))
    );
}

#[test]
fn test_asset_base_unit_conversion_and_invalid_amounts() {
    let env = Env::default();
    let contract_id = env.register(FamilyVaultContract, ());
    let client = FamilyVaultContractClient::new(&env, &contract_id);

    assert_eq!(client.convert_vnd_to_base_units(&1), 10_000_000);
    assert_eq!(client.convert_vnd_to_base_units(&500_000), 5_000_000_000_000);
    assert_eq!(fvnd_base_units_to_vnd(5_000_000_000_000), Ok(500_000));

    assert_eq!(
        client.try_convert_vnd_to_base_units(&0),
        Err(Ok(ContractError::InvalidAmount))
    );
    assert_eq!(
        client.try_convert_vnd_to_base_units(&-100),
        Err(Ok(ContractError::InvalidAmount))
    );
    assert_eq!(
        fvnd_base_units_to_vnd(10_000_001),
        Err(ContractError::InvalidAmount)
    );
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
    let res = client.try_initialize_vault(
        &vault_id,
        &admin,
        &sac,
        &members,
        &bad_rules,
        &active_funds,
    );
    assert_eq!(res, Err(Ok(ContractError::InvalidAmount)));

    assert_eq!(month_epoch_vn(1_796_059_800), 202612);
    assert_eq!(month_epoch_vn(1_796_056_200), 202611);
}
