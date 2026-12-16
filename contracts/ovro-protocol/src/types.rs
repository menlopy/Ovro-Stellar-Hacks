use soroban_sdk::{contracttype, Address, BytesN, String};

/// On-chain license status. Only pseudonymous identifiers and hashes are stored on-chain.
/// NEVER store personal data, emails, names, or raw datasets on Stellar.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum LicenseStatus {
    Active = 1,
    Revoked = 2,
    Expired = 3,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ProtocolConfig {
    pub admin: Address,
    pub treasury: Address,
    pub usdc_token: Address,
    pub commission_bps: u32, // e.g., 1200 = 12.00%
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LicenseRecord {
    pub license_hash: BytesN<32>,
    pub owner_pseudonym: String,
    pub org_pseudonym: String,
    pub owner_wallet: Address,
    pub purpose_code: String,
    pub status: LicenseStatus,
    pub registered_at: u64,
    pub expires_at: u64,
    pub revoked_at: Option<u64>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ConsentRecord {
    pub license_hash: BytesN<32>,
    pub consent_hash: BytesN<32>,
    pub owner_pseudonym: String,
    pub action: String, // "GRANTED" | "REVOKED"
    pub purpose_code: String,
    pub recorded_at: u64,
}

/// Cryptographic commitment to a privacy-preserving Consent-to-Compute execution.
/// Commits only job hash, aggregated result SHA-256, and privacy params (k-anonymity, epsilon) hash.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ComputeAttestation {
    pub job_hash: BytesN<32>,
    pub pool_id: BytesN<32>,
    pub org_pseudonym: String,
    pub submitter: Address,
    pub purpose_code: String,
    pub result_sha256: BytesN<32>,
    pub privacy_params_hash: BytesN<32>,
    pub contributors_count: u32,
    pub attested_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EscrowPool {
    pub pool_id: BytesN<32>,
    pub payer: Address,
    pub gross_amount: i128,
    pub settled: bool,
    pub funded_at: u64,
    pub settled_at: Option<u64>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PayoutAllocation {
    pub recipient_wallet: Address,
    pub license_hash: BytesN<32>,
    pub amount: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SettlementReceipt {
    pub pool_id: BytesN<32>,
    pub gross_amount: i128,
    pub commission_amount: i128,
    pub contributor_pool: i128,
    pub recipients_count: u32,
    pub settled_at: u64,
}

#[contracttype]
pub enum DataKey {
    Config,
    License(BytesN<32>),
    ConsentLog(BytesN<32>),
    Attestation(BytesN<32>),
    Escrow(BytesN<32>),
    Settlement(BytesN<32>),
}
