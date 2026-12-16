#![cfg(test)]

use super::*;
use soroban_sdk::{
    testutils::{Address as _, Events, Ledger},
    token::StellarAssetClient,
    Address, BytesN, Env, String, Vec,
};

#[test]
fn test_license_lifecycle_consent_events_and_revocation() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|li| {
        li.timestamp = 1_700_000_000;
    });

    let contract_id = env.register(OvroProtocolContract, ());
    let client = OvroProtocolContractClient::new(&env, &contract_id);

    let admin = Address::generate(&env);
    let treasury = Address::generate(&env);
    let usdc_admin = Address::generate(&env);
    let usdc_id = env.register_stellar_asset_contract_v2(usdc_admin).address();

    client.initialize(&admin, &treasury, &usdc_id, &1200);

    let owner = Address::generate(&env);
    let lic_hash = BytesN::from_array(&env, &[7u8; 32]);
    let consent_hash = BytesN::from_array(&env, &[9u8; 32]);
    let purpose = String::from_str(&env, "PUBLIC_HEALTH_STUDY");
    let wrong_purpose = String::from_str(&env, "MARKET_INTELLIGENCE");

    let expires_at = 1_700_000_000 + 86_400 * 30;
    let lic = client.register_license(
        &lic_hash,
        &String::from_str(&env, "ovro_pid_owner_01"),
        &String::from_str(&env, "ovro_pid_org_01"),
        &owner,
        &purpose,
        &expires_at,
    );
    assert_eq!(lic.status, LicenseStatus::Active);

    // Authorized for matching purpose, rejected for wrong purpose
    assert!(client.is_license_authorized(&lic_hash, &purpose));
    assert!(!client.is_license_authorized(&lic_hash, &wrong_purpose));

    // Record verifiable consent
    client.record_consent(
        &lic_hash,
        &consent_hash,
        &owner,
        &String::from_str(&env, "GRANTED"),
        &purpose,
    );
    assert_eq!(client.get_consent_log(&lic_hash).len(), 1);

    // Revoke license — immediately blocks future authorization and emits lic_rev event
    let revoked = client.revoke_license(&lic_hash, &owner);
    assert_eq!(revoked.status, LicenseStatus::Revoked);
    assert!(!env.events().all().events().is_empty());
    assert!(!client.is_license_authorized(&lic_hash, &purpose));
}

#[test]
fn test_compute_attestation_commit_and_read() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|li| {
        li.timestamp = 1_700_000_500;
    });

    let contract_id = env.register(OvroProtocolContract, ());
    let client = OvroProtocolContractClient::new(&env, &contract_id);

    let submitter = Address::generate(&env);
    let job_hash = BytesN::from_array(&env, &[11u8; 32]);
    let pool_id = BytesN::from_array(&env, &[22u8; 32]);
    let result_sha = BytesN::from_array(&env, &[33u8; 32]);
    let privacy_sha = BytesN::from_array(&env, &[44u8; 32]);

    let attested = client.record_compute_attestation(
        &job_hash,
        &pool_id,
        &String::from_str(&env, "ovro_pid_nordic_01"),
        &submitter,
        &String::from_str(&env, "PUBLIC_HEALTH_STUDY"),
        &result_sha,
        &privacy_sha,
        &6u32,
    );

    assert_eq!(attested.contributors_count, 6);
    assert_eq!(attested.result_sha256, result_sha);

    let fetched = client.get_compute_attestation(&job_hash);
    assert_eq!(fetched.privacy_params_hash, privacy_sha);
    assert_eq!(fetched.attested_at, 1_700_000_500);
}

#[test]
fn test_escrow_and_fair_revenue_usdc_settlement() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|li| {
        li.timestamp = 1_700_000_000;
    });

    let contract_id = env.register(OvroProtocolContract, ());
    let client = OvroProtocolContractClient::new(&env, &contract_id);

    let admin = Address::generate(&env);
    let treasury = Address::generate(&env);
    let payer = Address::generate(&env);
    let contributor_a = Address::generate(&env);
    let contributor_b = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract_v2(token_admin);
    let token_addr = token_contract.address();
    let asset_admin = StellarAssetClient::new(&env, &token_addr);
    let token_client = token::Client::new(&env, &token_addr);

    // Mint 1000 USDC (7 decimals on Stellar) to organization payer
    let gross: i128 = 1_000_0000000;
    asset_admin.mint(&payer, &gross);

    client.initialize(&admin, &treasury, &token_addr, &1200); // 12% commission

    let pool_id = BytesN::from_array(&env, &[42u8; 32]);
    client.fund_escrow(&pool_id, &payer, &gross);
    assert_eq!(token_client.balance(&contract_id), gross);

    // 12% commission = 120 USDC; contributor pool = 880 USDC (500 + 380)
    let mut allocs = Vec::new(&env);
    allocs.push_back(PayoutAllocation {
        recipient_wallet: contributor_a.clone(),
        license_hash: BytesN::from_array(&env, &[1u8; 32]),
        amount: 500_0000000,
    });
    allocs.push_back(PayoutAllocation {
        recipient_wallet: contributor_b.clone(),
        license_hash: BytesN::from_array(&env, &[2u8; 32]),
        amount: 380_0000000,
    });

    let receipt = client.settle_revenue(&pool_id, &allocs);
    assert_eq!(receipt.commission_amount, 120_0000000);
    assert_eq!(receipt.contributor_pool, 880_0000000);
    assert_eq!(token_client.balance(&treasury), 120_0000000);
    assert_eq!(token_client.balance(&contributor_a), 500_0000000);
    assert_eq!(token_client.balance(&contributor_b), 380_0000000);
}
