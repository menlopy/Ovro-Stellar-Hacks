#![no_std]

mod errors;
mod types;

#[cfg(test)]
mod test;

use soroban_sdk::{contract, contractimpl, symbol_short, token, Address, BytesN, Env, String, Vec};

pub use errors::OvroError;
pub use types::{
    ComputeAttestation, ConsentRecord, DataKey, EscrowPool, LicenseRecord, LicenseStatus,
    PayoutAllocation, ProtocolConfig, SettlementReceipt,
};

const MAX_COMMISSION_BPS: u32 = 3000; // Hard cap at 30%

#[contract]
pub struct OvroProtocolContract;

#[contractimpl]
impl OvroProtocolContract {
    /// Initializes protocol configuration with admin, treasury, commission rate (bps), and Stellar USDC SAC token address.
    pub fn initialize(
        env: Env,
        admin: Address,
        treasury: Address,
        usdc_token: Address,
        commission_bps: u32,
    ) -> Result<(), OvroError> {
        if env.storage().instance().has(&DataKey::Config) {
            return Err(OvroError::AlreadyInitialized);
        }
        if commission_bps > MAX_COMMISSION_BPS {
            return Err(OvroError::InvalidCommissionBps);
        }
        admin.require_auth();

        let cfg = ProtocolConfig {
            admin: admin.clone(),
            treasury: treasury.clone(),
            usdc_token: usdc_token.clone(),
            commission_bps,
        };
        env.storage().instance().set(&DataKey::Config, &cfg);

        env.events().publish(
            (symbol_short!("ovro"), symbol_short!("init")),
            (admin, treasury, usdc_token, commission_bps),
        );
        Ok(())
    }

    pub fn get_config(env: Env) -> Result<ProtocolConfig, OvroError> {
        env.storage()
            .instance()
            .get(&DataKey::Config)
            .ok_or(OvroError::NotInitialized)
    }

    pub fn update_commission(env: Env, new_commission_bps: u32) -> Result<(), OvroError> {
        if new_commission_bps > MAX_COMMISSION_BPS {
            return Err(OvroError::InvalidCommissionBps);
        }
        let mut cfg = Self::get_config(env.clone())?;
        cfg.admin.require_auth();
        cfg.commission_bps = new_commission_bps;
        env.storage().instance().set(&DataKey::Config, &cfg);

        env.events().publish(
            (symbol_short!("ovro"), symbol_short!("comm_upd")),
            new_commission_bps,
        );
        Ok(())
    }

    /// 1. Registers an immutable, pseudonymous data license on-chain.
    /// Stores ONLY SHA-256 license hash, pseudonymous IDs, purpose code, and expiration timestamp.
    pub fn register_license(
        env: Env,
        license_hash: BytesN<32>,
        owner_pseudonym: String,
        org_pseudonym: String,
        owner_wallet: Address,
        purpose_code: String,
        expires_at: u64,
    ) -> Result<LicenseRecord, OvroError> {
        owner_wallet.require_auth();

        let now = env.ledger().timestamp();
        if expires_at <= now {
            return Err(OvroError::InvalidExpiration);
        }

        let key = DataKey::License(license_hash.clone());
        if env.storage().persistent().has(&key) {
            return Err(OvroError::LicenseAlreadyExists);
        }

        let record = LicenseRecord {
            license_hash: license_hash.clone(),
            owner_pseudonym: owner_pseudonym.clone(),
            org_pseudonym: org_pseudonym.clone(),
            owner_wallet: owner_wallet.clone(),
            purpose_code: purpose_code.clone(),
            status: LicenseStatus::Active,
            registered_at: now,
            expires_at,
            revoked_at: None,
        };

        env.storage().persistent().set(&key, &record);

        env.events().publish(
            (symbol_short!("ovro"), symbol_short!("lic_reg")),
            (license_hash, owner_pseudonym, org_pseudonym, purpose_code, expires_at),
        );
        Ok(record)
    }

    /// 2. Appends a verifiable consent hash record linked to an existing license.
    pub fn record_consent(
        env: Env,
        license_hash: BytesN<32>,
        consent_hash: BytesN<32>,
        owner_wallet: Address,
        action: String,
        purpose_code: String,
    ) -> Result<ConsentRecord, OvroError> {
        owner_wallet.require_auth();

        let lic: LicenseRecord = env
            .storage()
            .persistent()
            .get(&DataKey::License(license_hash.clone()))
            .ok_or(OvroError::LicenseNotFound)?;

        if lic.owner_wallet != owner_wallet {
            return Err(OvroError::Unauthorized);
        }

        let now = env.ledger().timestamp();
        let entry = ConsentRecord {
            license_hash: license_hash.clone(),
            consent_hash: consent_hash.clone(),
            owner_pseudonym: lic.owner_pseudonym,
            action: action.clone(),
            purpose_code: purpose_code.clone(),
            recorded_at: now,
        };

        let log_key = DataKey::ConsentLog(license_hash.clone());
        let mut history: Vec<ConsentRecord> = env
            .storage()
            .persistent()
            .get(&log_key)
            .unwrap_or_else(|| Vec::new(&env));
        history.push_back(entry.clone());
        env.storage().persistent().set(&log_key, &history);

        env.events().publish(
            (symbol_short!("ovro"), symbol_short!("consent")),
            (license_hash, consent_hash, action, purpose_code, now),
        );
        Ok(entry)
    }

    /// 3. Revokes future authorized access for a license.
    /// Revocation takes effect immediately for all future authorization checks.
    pub fn revoke_license(
        env: Env,
        license_hash: BytesN<32>,
        owner_wallet: Address,
    ) -> Result<LicenseRecord, OvroError> {
        owner_wallet.require_auth();

        let key = DataKey::License(license_hash.clone());
        let mut lic: LicenseRecord = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(OvroError::LicenseNotFound)?;

        if lic.owner_wallet != owner_wallet {
            return Err(OvroError::Unauthorized);
        }
        if lic.status != LicenseStatus::Active {
            return Err(OvroError::LicenseNotActive);
        }

        let now = env.ledger().timestamp();
        lic.status = LicenseStatus::Revoked;
        lic.revoked_at = Some(now);
        env.storage().persistent().set(&key, &lic);

        env.events().publish(
            (symbol_short!("ovro"), symbol_short!("lic_rev")),
            (license_hash, lic.owner_pseudonym.clone(), now),
        );
        Ok(lic)
    }

    /// Verifies on-chain whether a license is currently active, non-revoked, non-expired,
    /// and matches the requested usage purpose.
    pub fn is_license_authorized(
        env: Env,
        license_hash: BytesN<32>,
        requested_purpose: String,
    ) -> bool {
        let key = DataKey::License(license_hash);
        let lic: Option<LicenseRecord> = env.storage().persistent().get(&key);
        match lic {
            Some(record) => {
                let now = env.ledger().timestamp();
                record.status == LicenseStatus::Active
                    && record.revoked_at.is_none()
                    && record.expires_at > now
                    && record.purpose_code == requested_purpose
            }
            None => false,
        }
    }

    pub fn get_license(env: Env, license_hash: BytesN<32>) -> Result<LicenseRecord, OvroError> {
        let mut lic: LicenseRecord = env
            .storage()
            .persistent()
            .get(&DataKey::License(license_hash))
            .ok_or(OvroError::LicenseNotFound)?;

        if lic.status == LicenseStatus::Active && env.ledger().timestamp() >= lic.expires_at {
            lic.status = LicenseStatus::Expired;
        }
        Ok(lic)
    }

    pub fn get_consent_log(env: Env, license_hash: BytesN<32>) -> Vec<ConsentRecord> {
        env.storage()
            .persistent()
            .get(&DataKey::ConsentLog(license_hash))
            .unwrap_or_else(|| Vec::new(&env))
    }

    /// 4. Records an immutable cryptographic attestation for an isolated Consent-to-Compute execution.
    /// Commits SHA-256 hashes of the aggregated output and privacy parameters (k-anonymity, epsilon)
    /// without revealing any underlying personal data.
    pub fn record_compute_attestation(
        env: Env,
        job_hash: BytesN<32>,
        pool_id: BytesN<32>,
        org_pseudonym: String,
        submitter: Address,
        purpose_code: String,
        result_sha256: BytesN<32>,
        privacy_params_hash: BytesN<32>,
        contributors_count: u32,
    ) -> Result<ComputeAttestation, OvroError> {
        submitter.require_auth();

        let key = DataKey::Attestation(job_hash.clone());
        if env.storage().persistent().has(&key) {
            return Err(OvroError::AttestationAlreadyExists);
        }

        let now = env.ledger().timestamp();
        let attestation = ComputeAttestation {
            job_hash: job_hash.clone(),
            pool_id: pool_id.clone(),
            org_pseudonym: org_pseudonym.clone(),
            submitter,
            purpose_code: purpose_code.clone(),
            result_sha256: result_sha256.clone(),
            privacy_params_hash: privacy_params_hash.clone(),
            contributors_count,
            attested_at: now,
        };

        env.storage().persistent().set(&key, &attestation);

        env.events().publish(
            (symbol_short!("ovro"), symbol_short!("cmp_att")),
            (
                job_hash,
                pool_id,
                org_pseudonym,
                purpose_code,
                result_sha256,
                privacy_params_hash,
                contributors_count,
                now,
            ),
        );
        Ok(attestation)
    }

    pub fn get_compute_attestation(
        env: Env,
        job_hash: BytesN<32>,
    ) -> Result<ComputeAttestation, OvroError> {
        env.storage()
            .persistent()
            .get(&DataKey::Attestation(job_hash))
            .ok_or(OvroError::AttestationNotFound)
    }

    /// 5. Funds a Stellar USDC escrow pool for a licensed compute analysis.
    pub fn fund_escrow(
        env: Env,
        pool_id: BytesN<32>,
        payer: Address,
        gross_amount: i128,
    ) -> Result<EscrowPool, OvroError> {
        if gross_amount <= 0 {
            return Err(OvroError::InvalidAmount);
        }
        payer.require_auth();

        let cfg = Self::get_config(env.clone())?;
        let key = DataKey::Escrow(pool_id.clone());
        if env.storage().persistent().has(&key) {
            return Err(OvroError::EscrowAlreadyExists);
        }

        let token_client = token::Client::new(&env, &cfg.usdc_token);
        token_client.transfer(&payer, &env.current_contract_address(), &gross_amount);

        let now = env.ledger().timestamp();
        let pool = EscrowPool {
            pool_id: pool_id.clone(),
            payer: payer.clone(),
            gross_amount,
            settled: false,
            funded_at: now,
            settled_at: None,
        };
        env.storage().persistent().set(&key, &pool);

        env.events().publish(
            (symbol_short!("ovro"), symbol_short!("esc_fund")),
            (pool_id, payer, gross_amount, now),
        );
        Ok(pool)
    }

    /// 6. Settles an escrowed USDC pool: routes platform commission to treasury and distributes
    /// the remaining contributor pool proportionally to each verified contributor wallet.
    pub fn settle_revenue(
        env: Env,
        pool_id: BytesN<32>,
        allocations: Vec<PayoutAllocation>,
    ) -> Result<SettlementReceipt, OvroError> {
        let cfg = Self::get_config(env.clone())?;
        cfg.admin.require_auth();

        let key = DataKey::Escrow(pool_id.clone());
        let mut pool: EscrowPool = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(OvroError::EscrowNotFound)?;

        if pool.settled {
            return Err(OvroError::EscrowAlreadySettled);
        }

        let commission = (pool.gross_amount * (cfg.commission_bps as i128)) / 10_000;
        let contributor_pool = pool.gross_amount - commission;

        let mut allocated_sum: i128 = 0;
        for alloc in allocations.iter() {
            if alloc.amount <= 0 {
                return Err(OvroError::InvalidAmount);
            }
            allocated_sum += alloc.amount;
        }

        if allocated_sum != contributor_pool {
            return Err(OvroError::AllocationMismatch);
        }

        let token_client = token::Client::new(&env, &cfg.usdc_token);
        let contract_addr = env.current_contract_address();

        if commission > 0 {
            token_client.transfer(&contract_addr, &cfg.treasury, &commission);
        }

        for alloc in allocations.iter() {
            token_client.transfer(&contract_addr, &alloc.recipient_wallet, &alloc.amount);
        }

        let now = env.ledger().timestamp();
        pool.settled = true;
        pool.settled_at = Some(now);
        env.storage().persistent().set(&key, &pool);

        let receipt = SettlementReceipt {
            pool_id: pool_id.clone(),
            gross_amount: pool.gross_amount,
            commission_amount: commission,
            contributor_pool,
            recipients_count: allocations.len(),
            settled_at: now,
        };
        env.storage()
            .persistent()
            .set(&DataKey::Settlement(pool_id.clone()), &receipt);

        env.events().publish(
            (symbol_short!("ovro"), symbol_short!("rev_set")),
            (
                pool_id,
                pool.gross_amount,
                commission,
                contributor_pool,
                allocations.len(),
                now,
            ),
        );
        Ok(receipt)
    }

    pub fn get_settlement(env: Env, pool_id: BytesN<32>) -> Option<SettlementReceipt> {
        env.storage().persistent().get(&DataKey::Settlement(pool_id))
    }
}
