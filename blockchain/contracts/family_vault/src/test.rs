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
    assert_eq!(state.contract_version, 3);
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

#[test]
fn test_spend_tiers_boundaries_reservation_and_execution() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|li| {
        li.timestamp = 1_796_374_800;
    });

    let contract_id = env.register(FamilyVaultContract, ());
    let client = FamilyVaultContractClient::new(&env, &contract_id);

    let vault_id = BytesN::from_array(&env, &[30u8; 32]);
    let issuer = Address::generate(&env);
    let distributor = Address::generate(&env);
    let admin = Address::generate(&env);
    let mom = Address::generate(&env);
    let dad = Address::generate(&env);
    let child = Address::generate(&env);
    let merchant = Address::generate(&env);

    let (sac_addr, sac_admin, token_client) = setup_fvnd_sac(&env, &issuer);
    sac_admin.mint(&distributor, &500_000_000_000_000);

    let members = vec![
        &env,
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
        MemberPermissions {
            address: dad.clone(),
            can_contribute: false,
            can_request_spend: true,
            can_approve: true,
            can_emergency_spend: false,
            is_primary_contributor: false,
            active: true,
        },
        MemberPermissions {
            address: child.clone(),
            can_contribute: false,
            can_request_spend: true,
            can_approve: false,
            can_emergency_spend: false,
            is_primary_contributor: false,
            active: true,
        },
    ];

    client.initialize_vault(
        &vault_id,
        &admin,
        &sac_addr,
        &members,
        &default_rules(),
        &vec![&env, true, true, true, true, false],
    );

    // Fund 20,000,000 VND (10M Living, 10M Emergency)
    client.record_contribution(
        &vault_id,
        &BytesN::from_array(&env, &[31u8; 32]),
        &admin,
        &distributor,
        &20_000_000,
        &vec![
            &env,
            ContributionAllocation {
                category: SubFundCategory::Living,
                amount_vnd: 10_000_000,
            },
            ContributionAllocation {
                category: SubFundCategory::Emergency,
                amount_vnd: 10_000_000,
            },
        ],
    );

    // 1. Exactly 500,000 VND -> AutoWithinLimit, immediate SAC transfer
    let r1 = BytesN::from_array(&env, &[41u8; 32]);
    let tier1 = client.create_expense_request(
        &vault_id,
        &r1,
        &mom,
        &SubFundCategory::Living,
        &merchant,
        &500_000,
        &BytesN::from_array(&env, &[1u8; 32]),
        &false,
    );
    assert_eq!(tier1, ApprovalTier::AutoWithinLimit);
    assert_eq!(token_client.balance(&merchant), 5_000_000_000_000);
    assert_eq!(
        client.try_execute_expense(&vault_id, &r1),
        Err(Ok(ContractError::ProposalAlreadyExecuted))
    );

    // 2. 500,001 VND -> ContributorRequired, reserves balance, blocks self-approval & non-approver
    let r2 = BytesN::from_array(&env, &[42u8; 32]);
    let tier2 = client.create_expense_request(
        &vault_id,
        &r2,
        &mom,
        &SubFundCategory::Living,
        &merchant,
        &500_001,
        &BytesN::from_array(&env, &[2u8; 32]),
        &false,
    );
    assert_eq!(tier2, ApprovalTier::ContributorRequired);
    assert_eq!(
        client.try_approve_request(&vault_id, &r2, &mom),
        Err(Ok(ContractError::SelfApprovalForbidden))
    );
    assert_eq!(
        client.try_approve_request(&vault_id, &r2, &child),
        Err(Ok(ContractError::UnauthorizedMember))
    );
    // Dad has CAN_APPROVE=true but CAN_CONTRIBUTE=false: stays Pending until admin (contributor) approves!
    let status_after_dad = client.approve_request(&vault_id, &r2, &dad);
    assert_eq!(status_after_dad, ProposalStatus::Pending);
    assert_eq!(
        client.try_approve_request(&vault_id, &r2, &dad),
        Err(Ok(ContractError::DuplicateVote))
    );
    let status_after_admin = client.approve_request(&vault_id, &r2, &admin);
    assert_eq!(status_after_admin, ProposalStatus::Approved);
    client.execute_expense(&vault_id, &r2);
    assert_eq!(token_client.balance(&merchant), 10_000_010_000_000);

    // 3. 5,000,000 VND (exact large spend threshold) by child -> 3 eligible approvers (admin, mom, dad), quorum=2
    let r3 = BytesN::from_array(&env, &[43u8; 32]);
    let tier3 = client.create_expense_request(
        &vault_id,
        &r3,
        &child,
        &SubFundCategory::Living,
        &merchant,
        &5_000_000,
        &BytesN::from_array(&env, &[3u8; 32]),
        &false,
    );
    assert_eq!(tier3, ApprovalTier::Consensus2Of3);
    // Concurrent spend exceeding remaining available balance (10M - 500k - 500,001 - 5M = 3,999,999) rejected
    let r_over = BytesN::from_array(&env, &[44u8; 32]);
    assert_eq!(
        client.try_create_expense_request(
            &vault_id,
            &r_over,
            &mom,
            &SubFundCategory::Living,
            &merchant,
            &4_000_000,
            &BytesN::from_array(&env, &[4u8; 32]),
            &false,
        ),
        Err(Ok(ContractError::InsufficientAvailableBalance))
    );
    // Mom + Dad approve (2/3 votes) -> still missing contributor approval -> stays Pending!
    assert_eq!(client.approve_request(&vault_id, &r3, &mom), ProposalStatus::Pending);
    assert_eq!(client.approve_request(&vault_id, &r3, &dad), ProposalStatus::Pending);
    // Admin (contributor) approves -> Approved!
    assert_eq!(client.approve_request(&vault_id, &r3, &admin), ProposalStatus::Approved);
    client.execute_expense(&vault_id, &r3);

    // 4. Emergency spend within limit vs unauthorized vs non-emergency category
    assert_eq!(
        client.try_create_expense_request(
            &vault_id,
            &BytesN::from_array(&env, &[45u8; 32]),
            &dad,
            &SubFundCategory::Emergency,
            &merchant,
            &1_000_000,
            &BytesN::from_array(&env, &[5u8; 32]),
            &true,
        ),
        Err(Ok(ContractError::EmergencySpendForbidden))
    );
    let r_emerg = BytesN::from_array(&env, &[46u8; 32]);
    let tier_emerg = client.create_expense_request(
        &vault_id,
        &r_emerg,
        &mom,
        &SubFundCategory::Emergency,
        &merchant,
        &2_000_000,
        &BytesN::from_array(&env, &[6u8; 32]),
        &true,
    );
    assert_eq!(tier_emerg, ApprovalTier::EmergencyAuto);

    let state = client.get_vault_state(&vault_id);
    assert_eq!(state.total_balance, 11_999_999);
    assert_eq!(client.get_contract_fvnd_balance(&vault_id), 119_999_990_000_000);
}

#[test]
fn test_early_rejection_expiry_cancel_transfer_and_rules_consensus() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|li| {
        li.timestamp = 1_796_374_800;
    });

    let contract_id = env.register(FamilyVaultContract, ());
    let client = FamilyVaultContractClient::new(&env, &contract_id);

    let vault_id = BytesN::from_array(&env, &[50u8; 32]);
    let issuer = Address::generate(&env);
    let distributor = Address::generate(&env);
    let admin = Address::generate(&env);
    let mom = Address::generate(&env);
    let dad = Address::generate(&env);
    let merchant = Address::generate(&env);

    let (sac_addr, sac_admin, _) = setup_fvnd_sac(&env, &issuer);
    sac_admin.mint(&distributor, &200_000_000_000_000);

    let members = vec![
        &env,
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
        MemberPermissions {
            address: dad.clone(),
            can_contribute: false,
            can_request_spend: true,
            can_approve: true,
            can_emergency_spend: false,
            is_primary_contributor: false,
            active: true,
        },
    ];

    client.initialize_vault(
        &vault_id,
        &admin,
        &sac_addr,
        &members,
        &default_rules(),
        &vec![&env, true, true, true, true, false],
    );
    client.record_contribution(
        &vault_id,
        &BytesN::from_array(&env, &[51u8; 32]),
        &admin,
        &distributor,
        &10_000_000,
        &vec![
            &env,
            ContributionAllocation {
                category: SubFundCategory::Living,
                amount_vnd: 10_000_000,
            },
        ],
    );

    // Early rejection: contributor rejects a ContributorRequired request -> immediately Rejected & released
    let r_rej = BytesN::from_array(&env, &[52u8; 32]);
    client.create_expense_request(
        &vault_id,
        &r_rej,
        &mom,
        &SubFundCategory::Living,
        &merchant,
        &1_000_000,
        &BytesN::from_array(&env, &[1u8; 32]),
        &false,
    );
    assert_eq!(client.get_vault_state(&vault_id).sub_funds.get(0).unwrap().locked_pending, 1_000_000);
    assert_eq!(client.reject_request(&vault_id, &r_rej, &admin), ProposalStatus::Rejected);
    assert_eq!(client.get_vault_state(&vault_id).sub_funds.get(0).unwrap().locked_pending, 0);

    // Expiry releases lock and blocks late voting
    let r_exp = BytesN::from_array(&env, &[53u8; 32]);
    client.create_expense_request(
        &vault_id,
        &r_exp,
        &mom,
        &SubFundCategory::Living,
        &merchant,
        &2_000_000,
        &BytesN::from_array(&env, &[2u8; 32]),
        &false,
    );
    env.ledger().with_mut(|li| {
        li.timestamp += 86_401;
    });
    assert_eq!(
        client.try_approve_request(&vault_id, &r_exp, &admin),
        Err(Ok(ContractError::ProposalExpired))
    );
    client.expire_request(&vault_id, &r_exp);
    assert_eq!(client.get_vault_state(&vault_id).sub_funds.get(0).unwrap().locked_pending, 0);

    // Internal Fund Transfer (Living -> Education) preserves total_balance
    let t_id = BytesN::from_array(&env, &[54u8; 32]);
    client.propose_fund_transfer(
        &vault_id,
        &t_id,
        &mom,
        &SubFundCategory::Living,
        &SubFundCategory::Education,
        &3_000_000,
        &BytesN::from_array(&env, &[3u8; 32]),
    );
    assert_eq!(client.approve_fund_transfer(&vault_id, &t_id, &admin), ProposalStatus::Approved);
    client.transfer_between_funds(&vault_id, &t_id);
    let st_after_xfer = client.get_vault_state(&vault_id);
    assert_eq!(st_after_xfer.total_balance, 10_000_000);
    assert_eq!(st_after_xfer.sub_funds.get(0).unwrap().balance, 7_000_000);
    assert_eq!(st_after_xfer.sub_funds.get(1).unwrap().balance, 3_000_000);

    // Rule update: 100% consensus required; 1 reject rejects immediately; approved updates rules_version
    let p_rej = BytesN::from_array(&env, &[55u8; 32]);
    let mut new_rules = default_rules();
    new_rules.per_tx_limit = 750_000;
    client.propose_rule_update(
        &vault_id,
        &p_rej,
        &admin,
        &true,
        &new_rules,
        &false,
        &vec![&env],
        &false,
        &vec![&env],
        &false,
        &vec![&env],
    );
    assert_eq!(client.reject_rule_update(&vault_id, &p_rej, &dad), ProposalStatus::Rejected);

    let p_ok = BytesN::from_array(&env, &[56u8; 32]);
    client.propose_rule_update(
        &vault_id,
        &p_ok,
        &admin,
        &true,
        &new_rules,
        &false,
        &vec![&env],
        &false,
        &vec![&env],
        &false,
        &vec![&env],
    );
    assert_eq!(client.approve_rule_update(&vault_id, &p_ok, &mom), ProposalStatus::Pending);
    assert_eq!(client.approve_rule_update(&vault_id, &p_ok, &dad), ProposalStatus::Approved);
    let next_ver = client.execute_rule_update(&vault_id, &p_ok);
    assert_eq!(next_ver, 2);
    assert_eq!(client.get_vault_state(&vault_id).rules.per_tx_limit, 750_000);
}

#[test]
fn test_two_person_contributor_large_spend_and_emergency_rules() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|li| {
        li.timestamp = 1_796_374_800;
    });

    let contract_id = env.register(FamilyVaultContract, ());
    let client = FamilyVaultContractClient::new(&env, &contract_id);

    let vault_id = BytesN::from_array(&env, &[60u8; 32]);
    let issuer = Address::generate(&env);
    let distributor = Address::generate(&env);
    let contributor = Address::generate(&env);
    let receiver = Address::generate(&env);
    let merchant = Address::generate(&env);

    let (sac_addr, sac_admin, token_client) = setup_fvnd_sac(&env, &issuer);
    sac_admin.mint(&distributor, &200_000_000_000_000);

    let members = vec![
        &env,
        MemberPermissions {
            address: contributor.clone(),
            can_contribute: true,
            can_request_spend: false, // Contributor can propose any spend even if flag omitted
            can_approve: true,
            can_emergency_spend: true,
            is_primary_contributor: true,
            active: true,
        },
        MemberPermissions {
            address: receiver.clone(),
            can_contribute: false,
            can_request_spend: true,
            can_approve: true,
            can_emergency_spend: false,
            is_primary_contributor: false,
            active: true,
        },
    ];
    let mut rules = default_rules();
    rules.large_spend_threshold = 501_000;

    client.initialize_vault(
        &vault_id,
        &contributor,
        &sac_addr,
        &members,
        &rules,
        &vec![&env, true, false, false, true, false],
    );

    client.record_contribution(
        &vault_id,
        &BytesN::from_array(&env, &[61u8; 32]),
        &contributor,
        &distributor,
        &10_000_000,
        &vec![
            &env,
            ContributionAllocation { category: SubFundCategory::Living, amount_vnd: 5_000_000 },
            ContributionAllocation { category: SubFundCategory::Emergency, amount_vnd: 5_000_000 },
        ],
    );

    // 1. In a 2-person vault, contributor requests > 500k -> Consensus2Of3 requiring receiver (1/1), NOT blocked!
    let r_big = BytesN::from_array(&env, &[62u8; 32]);
    let tier = client.create_expense_request(
        &vault_id,
        &r_big,
        &contributor,
        &SubFundCategory::Living,
        &merchant,
        &600_000,
        &BytesN::from_array(&env, &[7u8; 32]),
        &false,
    );
    assert_eq!(tier, ApprovalTier::Consensus2Of3);
    assert_eq!(client.approve_request(&vault_id, &r_big, &receiver), ProposalStatus::Approved);
    client.execute_expense(&vault_id, &r_big);

    // 2. Unauthorized member cannot spend from Emergency fund even with is_emergency=false
    assert_eq!(
        client.try_create_expense_request(
            &vault_id,
            &BytesN::from_array(&env, &[63u8; 32]),
            &receiver,
            &SubFundCategory::Emergency,
            &merchant,
            &100_000,
            &BytesN::from_array(&env, &[8u8; 32]),
            &false,
        ),
        Err(Ok(ContractError::EmergencySpendForbidden))
    );

    // 3. Authorized emergency spend executes immediately without approval even above old emergency limit
    let r_emg = BytesN::from_array(&env, &[64u8; 32]);
    let tier_emg = client.create_expense_request(
        &vault_id,
        &r_emg,
        &contributor,
        &SubFundCategory::Emergency,
        &merchant,
        &3_500_000,
        &BytesN::from_array(&env, &[9u8; 32]),
        &true,
    );
    assert_eq!(tier_emg, ApprovalTier::EmergencyAuto);
    assert_eq!(token_client.balance(&merchant), 41_000_000_000_000);
}

#[test]
fn test_five_person_remove_lost_member_needs_only_remaining_approvers() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|li| {
        li.timestamp = 1_796_374_800;
    });

    let contract_id = env.register(FamilyVaultContract, ());
    let client = FamilyVaultContractClient::new(&env, &contract_id);
    let vault_id = BytesN::from_array(&env, &[70u8; 32]);
    let issuer = Address::generate(&env);
    let (sac_addr, _, _) = setup_fvnd_sac(&env, &issuer);

    let m1 = Address::generate(&env);
    let m2 = Address::generate(&env);
    let m3 = Address::generate(&env);
    let m4 = Address::generate(&env);
    let lost_m5 = Address::generate(&env);

    let mk = |addr: &Address, prim: bool, active: bool| MemberPermissions {
        address: addr.clone(),
        can_contribute: true,
        can_request_spend: true,
        can_approve: active,
        can_emergency_spend: true,
        is_primary_contributor: prim,
        active,
    };

    client.initialize_vault(
        &vault_id,
        &m1,
        &sac_addr,
        &vec![
            &env,
            mk(&m1, true, true),
            mk(&m2, false, true),
            mk(&m3, false, true),
            mk(&m4, false, true),
            mk(&lost_m5, false, true),
        ],
        &default_rules(),
        &vec![&env, true, true, true, true, false],
    );

    let p_rem = BytesN::from_array(&env, &[71u8; 32]);
    let updated = vec![
        &env,
        mk(&m1, true, true),
        mk(&m2, false, true),
        mk(&m3, false, true),
        mk(&m4, false, true),
        mk(&lost_m5, false, false),
    ];
    let req_votes = client.propose_rule_update(
        &vault_id,
        &p_rem,
        &m1,
        &false,
        &default_rules(),
        &true,
        &updated,
        &false,
        &vec![&env],
        &false,
        &vec![&env],
    );
    // 5 members: m1 (proposer) + lost_m5 (removed) excluded => only m2, m3, m4 (3 votes) needed!
    assert_eq!(req_votes, 3);
    assert_eq!(client.approve_rule_update(&vault_id, &p_rem, &m2), ProposalStatus::Pending);
    assert_eq!(client.approve_rule_update(&vault_id, &p_rem, &m3), ProposalStatus::Pending);
    assert_eq!(client.approve_rule_update(&vault_id, &p_rem, &m4), ProposalStatus::Approved);
    client.execute_rule_update(&vault_id, &p_rem);
    let st = client.get_vault_state(&vault_id);
    assert!(!find_member(&st.members, &lost_m5).unwrap().active);
}
