# OVRO — The People's Data Economy

> **Your Data. Your Terms. Your Earnings.**

OVRO is a decentralized personal data economy platform enabling individuals to encrypt, control, license, and monetize their personal datasets while allowing organizations to run isolated, privacy-preserving analytics without ever receiving raw personal data—backed by Stellar and Soroban smart contracts.

---

## Live Demo (Stellar Hacks: Full Orbit)

| Resource | Link / Credentials |
|---|---|
| **Live Web App** | https://ovro-stellar-hacks-ewgu-murex.vercel.app |
| **Live API Health** | https://ovro-stellar-hacks-rouge.vercel.app/api/health |
| **Soroban Contract (Testnet)** | [`CB3J3TGNHX5OYR477ZT2ABC2O6PY53WLXQDEWMQ7T6U7S7AWNWKFNEQX`](https://stellar.expert/explorer/testnet/contract/CB3J3TGNHX5OYR477ZT2ABC2O6PY53WLXQDEWMQ7T6U7S7AWNWKFNEQX) |
| **Individual Account** | `alex@ovro.io` / `OvroDemo2026!` |
| **Organization Account** | `research@nordichealth.io` / `OvroDemo2026!` |
| **Administrator Account** | `admin@ovro.io` / `OvroAdmin2026!` |

---

## Architecture Overview

```
ovro/
├── apps/
│   ├── web/                  # Next.js 15, TypeScript, Tailwind CSS, Lucide, Recharts, Stellar Wallets Kit
│   └── api/                  # Node.js, TypeScript, Express REST API, Drizzle ORM (PostgreSQL / PGlite)
├── workers/
│   └── compute-worker/       # Isolated Python Consent-to-Compute worker (k-anonymity + Laplace DP)
├── contracts/
│   └── ovro-protocol/        # Rust Soroban smart contract (license, consent, revocation, USDC escrow/split)
├── packages/
│   └── shared/               # Shared domain types, enums, and Zod validation schemas
├── docker-compose.yml        # PostgreSQL 16 + API + Web stack
└── .env.example              # Complete documented environment variable template
```

## Core Capabilities

1. **Personal Data Vault (`/vault`)**
   - Supports 5 data categories: Fitness & Activity, Shopping & Consumer Behavior, Mobility & Transit, Digital Behavior, and Media Consumption.
   - Real **AES-256-GCM** encryption at rest with authenticated associated data (`AAD`) per dataset and SHA-256 integrity digests.
   - Upload custom JSON arrays or generate realistic synthetic datasets; configure allowed purposes, manual approval rules, minimum payout thresholds, and max license duration.

2. **Data Marketplace (`/marketplace`)**
   - Organizations filter anonymized data pools by category, quality score, and purpose without viewing raw personal rows or contributor emails.
   - Structured request builder sets cohort requirements, sample size, usage purpose, duration, and budget, dispatching transparent offers to matching vault owners.

3. **Consent & License Management (`/licenses`)**
   - Every license tracks owner, requesting organization, dataset reference, explicit purpose, start/expiration timestamps, payment amount, and verifiable consent hashes.
   - Contributors approve, reject, or revoke future access at any time.
   - **Honest Revocation Semantics**: Revoking a license immediately blocks all subsequent Consent-to-Compute jobs and future access, while clearly stating that revocation cannot retroactively erase previously delivered aggregate outputs or externally copied data.

4. **Privacy-Preserving Consent-to-Compute (`/compute`)**
   - Server-side gatekeeper validates license ownership, `ACTIVE` status, non-revocation, non-expiration, and exact purpose binding prior to ephemeral decryption.
   - Isolated Python subprocess (`workers/compute-worker/worker.py`) strips PII fields, enforces **k-anonymity** cohort suppression (default `k >= 5`), applies outlier clipping and **Laplace differential privacy** (`epsilon`), scrubs its temporary directory, and returns strictly aggregated outputs.
   - Clearly distinguishes implemented controls from future production hardening (AWS Nitro Enclaves / Intel SGX hardware TEEs, zero-knowledge compute proofs).

5. **Fair Revenue Engine (`/earnings`)**
   - Transparent configurable platform commission (default `12%`) and 4-factor contributor weighting (Quality 35%, Quantity 25%, Freshness 20%, Relevance 20%) with largest-remainder cent reconciliation.

6. **Stellar & Soroban Blockchain Integration (`/wallet` & `contracts/ovro-protocol`)**
   - Rust Soroban smart contract implements license registration, expiration checks, consent records, revocation, **privacy-preserving compute attestations (`record_compute_attestation`)**, USDC escrow funding, proportional revenue settlement, and **7 indexed Soroban contract events** (`ovro:init`, `ovro:lic_reg`, `ovro:consent`, `ovro:lic_rev`, `ovro:cmp_att`, `ovro:esc_fund`, `ovro:rev_set`).
   - Frontend integrates `@creit.tech/stellar-wallets-kit` (Freighter, xBull, Albedo, LOBSTR, Hana), real `@stellar/stellar-sdk` Testnet Horizon / Soroban RPC submission, and a **Live Soroban Contract Read Inspector** (`get_license`, `is_license_authorized`, `get_compute_attestation`).
   - **Zero PII on-chain**: Only pseudonymous HMAC IDs, SHA-256 license/consent/compute-attestation hashes, purpose codes, expiry timestamps, and settlement amounts touch Stellar.
   - **Zero simulated tx hashes**: Missing `SOROBAN_CONTRACT_ID` or `STELLAR_USDC_SAC_ID` is surfaced honestly in the UI and API.

7. **Data Usage Passport (`/passport`)**
   - Complete provenance timeline per individual with JSON and CSV exports supporting GDPR (Art. 15/30) and KVKK transparency obligations.

---

## Quick Start (Local Development)

### Prerequisites
- Node.js 20+ (`npm`)
- Python 3.9+ (for the isolated Consent-to-Compute worker)
- Optional: PostgreSQL 16 (via Docker Compose or local install; falls back to embedded PostgreSQL via PGlite automatically if `DATABASE_URL` is unset)
- Optional for smart contract deployment: Rust (`wasm32-unknown-unknown`) + `stellar-cli`

### Install & Run

```bash
cp .env.example .env
npm install --legacy-peer-deps
npm run build --workspace=@ovro/shared
npm run dev
```

- **Web App**: http://localhost:3000
- **REST API**: http://localhost:4000/api/health

### Initial Administrator Bootstrap
- **Administrator**: `admin@ovro.io` / `OvroAdmin2026!` (override via `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `.env`)
- Register new **Individual** and **Organization** accounts directly from `/login` (`Create Account`).
- Reset local database & vault at any time with `npm run db:reset`, or launch in production-speed local mode with `npm run start:fast`.

---

## Running Automated Tests

```bash
# Backend security, RBAC, AES-256-GCM, Fair Revenue, Compute & Revocation tests
npm test

# Python Consent-to-Compute worker privacy & k-anonymity tests
npm run test:worker

# Rust Soroban smart contract unit tests (requires Rust toolchain)
cd contracts/ovro-protocol && cargo test
```

## Deploying Soroban Smart Contract to Stellar Testnet

### Live Stellar Testnet Deployment (Verified)

| Artifact | Value / Verifiable Link |
|---|---|
| **Network** | Stellar Testnet (`Test SDF Network ; September 2015`) |
| **Soroban Contract ID** | `CB3J3TGNHX5OYR477ZT2ABC2O6PY53WLXQDEWMQ7T6U7S7AWNWKFNEQX` ([Stellar Expert](https://stellar.expert/explorer/testnet/contract/CB3J3TGNHX5OYR477ZT2ABC2O6PY53WLXQDEWMQ7T6U7S7AWNWKFNEQX) · [Stellar Lab](https://lab.stellar.org/r/testnet/contract/CB3J3TGNHX5OYR477ZT2ABC2O6PY53WLXQDEWMQ7T6U7S7AWNWKFNEQX)) |
| **WASM Hash (17.6 KB, Soroban SDK v30)** | `2b0c149911343abec0aa4023e864f2e4831c122ef501dc5ef1d18b034aa317e0` |
| **Testnet USDC SAC ID** | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` |
| **Contract Deploy Tx** | [83b01b04…7510078](https://stellar.expert/explorer/testnet/tx/83b01b04e6502bba958a4365a86b362a1d20d5a7ad658cbce237bd52b7510078) |
| **Initialize Tx (`ovro:init`, 12% fee)** | [a060a0f1…9de4f409](https://stellar.expert/explorer/testnet/tx/a060a0f12ce2a993158d7de883e7e704fee2db4e0225f6fe735aaada9de4f409) |
| **Genesis License Tx (`ovro:lic_reg`)** | [cfbc67d4…55f14be1](https://stellar.expert/explorer/testnet/tx/cfbc67d4595224df29c28a87f478d73d2089c7e9eca2c455cff9369555f14be1) (`hash: a1b2c3d4...8f90`) |
| **Genesis Compute Attestation Tx (`ovro:cmp_att`)** | [03acfc09…19b934d](https://stellar.expert/explorer/testnet/tx/03acfc091c2529df002d960fdffbba1238cfdad898b758f30bd5b2a2a19b934d) (`job: f1e2d3c4...1f00`) |

### Redeploying Your Own Instance

```bash
# Linux / macOS / WSL
./contracts/ovro-protocol/scripts/deploy-testnet.sh

# Windows PowerShell
.\contracts\ovro-protocol\scripts\deploy-testnet.ps1
```

Copy the output `SOROBAN_CONTRACT_ID`, `STELLAR_USDC_SAC_ID`, and `STELLAR_TREASURY_PUBLIC_KEY` into `.env` and restart the API and Web servers.
