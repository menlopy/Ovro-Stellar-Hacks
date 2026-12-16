import crypto from "crypto";
import {
  Account,
  Address,
  Contract,
  Horizon,
  Memo,
  Operation,
  StrKey,
  Transaction,
  TransactionBuilder,
  nativeToScVal,
  scValToNative,
  xdr,
  rpc as SorobanRpc,
} from "@stellar/stellar-sdk";
import { config } from "../config/env";

const SIM_DUMMY_ACCOUNT =
  "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

export interface StellarConfigStatus {
  network: string;
  networkPassphrase: string;
  horizonUrl: string;
  sorobanRpcUrl: string;
  sorobanContractId: string | null;
  usdcIssuer: string | null;
  usdcSacId: string | null;
  treasuryPublicKey: string | null;
  horizonConfigured: boolean;
  sorobanContractConfigured: boolean;
  usdcConfigured: boolean;
  missingConfiguration: string[];
  capabilities: {
    realTestnetMemoAnchoring: boolean;
    sorobanContractExecution: boolean;
    usdcTestnetSettlement: boolean;
    computeAttestationOnChain: boolean;
  };
  contractSpec: {
    crateName: string;
    entrypoints: string[];
    eventTopics: Array<{ topic: string; description: string }>;
  };
}

export function getStellarConfigStatus(): StellarConfigStatus {
  const missing: string[] = [];
  const hasContract = Boolean(config.stellar.sorobanContractId);
  const hasUsdcIssuer = Boolean(config.stellar.usdcIssuer);
  const hasUsdcSac = Boolean(config.stellar.usdcSacId);
  const hasTreasury = Boolean(config.stellar.treasuryPublicKey);

  if (!hasContract) {
    missing.push(
      "SOROBAN_CONTRACT_ID is not set. Deploy contracts/ovro-protocol to Stellar Testnet and add its Contract ID to .env to enable Soroban smart-contract invocations."
    );
  }
  if (!hasUsdcSac) {
    missing.push(
      "STELLAR_USDC_SAC_ID is not set. Configure Stellar Testnet USDC Soroban Asset Contract (SAC) to enable smart-contract USDC escrow and settlement."
    );
  }
  if (!hasTreasury) {
    missing.push(
      "STELLAR_TREASURY_PUBLIC_KEY is not set. Configure a Testnet treasury account public key for commission routing."
    );
  }

  return {
    network: config.stellar.network,
    networkPassphrase: config.stellar.networkPassphrase,
    horizonUrl: config.stellar.horizonUrl,
    sorobanRpcUrl: config.stellar.sorobanRpcUrl,
    sorobanContractId: hasContract ? config.stellar.sorobanContractId : null,
    usdcIssuer: hasUsdcIssuer ? config.stellar.usdcIssuer : null,
    usdcSacId: hasUsdcSac ? config.stellar.usdcSacId : null,
    treasuryPublicKey: hasTreasury ? config.stellar.treasuryPublicKey : null,
    horizonConfigured: Boolean(config.stellar.horizonUrl),
    sorobanContractConfigured: hasContract,
    usdcConfigured: hasUsdcIssuer && hasUsdcSac,
    missingConfiguration: missing,
    capabilities: {
      realTestnetMemoAnchoring: Boolean(config.stellar.horizonUrl),
      sorobanContractExecution: hasContract,
      usdcTestnetSettlement: hasContract && hasUsdcIssuer && hasUsdcSac,
      computeAttestationOnChain: Boolean(config.stellar.horizonUrl),
    },
    contractSpec: {
      crateName: "ovro-protocol",
      entrypoints: [
        "initialize(admin, treasury, usdc_token, commission_bps)",
        "register_license(license_hash, owner_pseudonym, org_pseudonym, owner_wallet, purpose_code, expires_at)",
        "record_consent(license_hash, consent_hash, owner_wallet, action, purpose_code)",
        "revoke_license(license_hash, owner_wallet)",
        "is_license_authorized(license_hash, requested_purpose) -> bool",
        "get_license(license_hash) -> LicenseRecord",
        "record_compute_attestation(job_hash, pool_id, org_pseudonym, submitter, purpose_code, result_sha256, privacy_params_hash, contributors_count)",
        "get_compute_attestation(job_hash) -> ComputeAttestation",
        "fund_escrow(pool_id, payer, gross_amount)",
        "settle_revenue(pool_id, allocations)",
      ],
      eventTopics: [
        { topic: "ovro:init", description: "Protocol initialized with treasury & USDC SAC" },
        { topic: "ovro:lic_reg", description: "Pseudonymous data license registered" },
        { topic: "ovro:consent", description: "Verifiable consent hash committed" },
        { topic: "ovro:lic_rev", description: "License revoked for future access" },
        { topic: "ovro:cmp_att", description: "Privacy-preserving compute proof attested" },
        { topic: "ovro:esc_fund", description: "USDC escrow pool funded" },
        { topic: "ovro:rev_set", description: "Revenue split settled to treasury & contributors" },
      ],
    },
  };
}

export function isValidStellarPublicKey(address: string): boolean {
  return StrKey.isValidEd25519PublicKey(address);
}

export function normalizeBytes32Hex(input: string): Buffer {
  const clean = input.trim().replace(/^0x/i, "");
  if (/^[0-9a-fA-F]{64}$/.test(clean)) {
    return Buffer.from(clean, "hex");
  }
  return crypto.createHash("sha256").update(input).digest();
}

export async function inspectStellarAccount(publicKey: string) {
  if (!isValidStellarPublicKey(publicKey)) {
    throw new Error("Invalid Stellar Ed25519 public key (must start with G...)");
  }
  const server = new Horizon.Server(config.stellar.horizonUrl);
  try {
    const account = await server.loadAccount(publicKey);
    const balances = account.balances.map((b) => {
      if (b.asset_type === "native") {
        return { asset: "XLM", balance: b.balance, issuer: null };
      }
      if ("asset_code" in b) {
        return {
          asset: b.asset_code,
          balance: b.balance,
          issuer: b.asset_issuer,
        };
      }
      return { asset: b.asset_type, balance: b.balance, issuer: null };
    });

    const hasUsdcTrustline = balances.some(
      (b) => b.asset === "USDC" && b.issuer === config.stellar.usdcIssuer
    );

    return {
      existsOnTestnet: true,
      publicKey,
      sequence: account.sequenceNumber(),
      balances,
      hasUsdcTrustline,
    };
  } catch (err: unknown) {
    const status =
      typeof err === "object" && err !== null && "response" in err
        ? (err as { response?: { status?: number } }).response?.status
        : undefined;
    if (status === 404) {
      return {
        existsOnTestnet: false,
        publicKey,
        sequence: null,
        balances: [],
        hasUsdcTrustline: false,
        friendbotUrl: `https://friendbot.stellar.org/?addr=${encodeURIComponent(publicKey)}`,
      };
    }
    throw new Error(
      `Unable to reach Stellar Horizon Testnet (${config.stellar.horizonUrl}): ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }
}

/**
 * Prepares a REAL unsigned Stellar Testnet transaction XDR aligned strictly with the
 * `contracts/ovro-protocol` Soroban ABI (or real L1 ManageData+MemoHash fallback when
 * SOROBAN_CONTRACT_ID is not yet configured).
 */
export async function prepareAnchorTransactionXdr(params: {
  sourcePublicKey: string;
  action: "REGISTER_LICENSE" | "RECORD_CONSENT" | "REVOKE_LICENSE";
  licenseHash: string;
  consentHash?: string;
  consentAction?: string;
  ownerPseudonymousId: string;
  orgPseudonymousId: string;
  purposeCode: string;
  expiresAtUnix: number;
}) {
  if (!isValidStellarPublicKey(params.sourcePublicKey)) {
    throw new Error("Invalid source Stellar public key");
  }

  const horizon = new Horizon.Server(config.stellar.horizonUrl);
  const account = await horizon.loadAccount(params.sourcePublicKey);
  const baseFee = await horizon.fetchBaseFee();
  const hashBytes = normalizeBytes32Hex(params.licenseHash);

  if (config.stellar.sorobanContractId) {
    const sorobanServer = new SorobanRpc.Server(config.stellar.sorobanRpcUrl);
    const contract = new Contract(config.stellar.sorobanContractId);
    const ownerWalletScVal = new Address(params.sourcePublicKey).toScVal();

    let op;
    if (params.action === "REGISTER_LICENSE") {
      // Matches lib.rs: register_license(license_hash, owner_pseudonym, org_pseudonym, owner_wallet, purpose_code, expires_at)
      op = contract.call(
        "register_license",
        nativeToScVal(hashBytes, { type: "bytes" }),
        nativeToScVal(params.ownerPseudonymousId, { type: "string" }),
        nativeToScVal(params.orgPseudonymousId, { type: "string" }),
        ownerWalletScVal,
        nativeToScVal(params.purposeCode, { type: "string" }),
        nativeToScVal(BigInt(params.expiresAtUnix), { type: "u64" })
      );
    } else if (params.action === "REVOKE_LICENSE") {
      // Matches lib.rs: revoke_license(license_hash, owner_wallet)
      op = contract.call(
        "revoke_license",
        nativeToScVal(hashBytes, { type: "bytes" }),
        ownerWalletScVal
      );
    } else {
      // Matches lib.rs: record_consent(license_hash, consent_hash, owner_wallet, action, purpose_code)
      const consentBytes = normalizeBytes32Hex(
        params.consentHash || params.licenseHash
      );
      op = contract.call(
        "record_consent",
        nativeToScVal(hashBytes, { type: "bytes" }),
        nativeToScVal(consentBytes, { type: "bytes" }),
        ownerWalletScVal,
        nativeToScVal(params.consentAction || "GRANTED", { type: "string" }),
        nativeToScVal(params.purposeCode, { type: "string" })
      );
    }

    const rawTx = new TransactionBuilder(account, {
      fee: String(Math.max(baseFee, 100000)),
      networkPassphrase: config.stellar.networkPassphrase,
    })
      .addOperation(op)
      .setTimeout(300)
      .build();

    const prepared = await sorobanServer.prepareTransaction(rawTx);
    return {
      mode: "SOROBAN_CONTRACT" as const,
      contractId: config.stellar.sorobanContractId,
      networkPassphrase: config.stellar.networkPassphrase,
      xdr: prepared.toXDR(),
      onChainPayloadNotice:
        "Contains only pseudonymous IDs, SHA-256 license/consent hashes, purpose code, and expiry timestamp. Zero PII.",
    };
  }

  // Real Stellar Testnet L1 ManageData + MemoHash anchoring fallback
  const shortKey = `ovro:${params.action.slice(0, 10).toLowerCase()}:${hashBytes
    .toString("hex")
    .slice(0, 12)}`;
  const compactValue = `${params.purposeCode.slice(0, 18)}|${params.expiresAtUnix}`;

  const tx = new TransactionBuilder(account, {
    fee: String(baseFee),
    networkPassphrase: config.stellar.networkPassphrase,
  })
    .addMemo(Memo.hash(hashBytes.toString("hex")))
    .addOperation(
      Operation.manageData({
        name: shortKey.slice(0, 64),
        value: compactValue.slice(0, 64),
      })
    )
    .setTimeout(300)
    .build();

  return {
    mode: "STELLAR_TESTNET_MEMO_ANCHOR" as const,
    contractId: null,
    networkPassphrase: config.stellar.networkPassphrase,
    xdr: tx.toXDR(),
    configurationNotice:
      "SOROBAN_CONTRACT_ID is not configured; prepared a real Stellar Testnet L1 ManageData+MemoHash anchoring transaction instead. Deploy contracts/ovro-protocol and set SOROBAN_CONTRACT_ID to invoke the Soroban smart contract directly.",
    onChainPayloadNotice:
      "Contains only pseudonymous SHA-256 hash and purpose/expiry metadata. Zero PII.",
  };
}

/**
 * Prepares a REAL unsigned Stellar Testnet transaction to attest a privacy-preserving
 * Consent-to-Compute execution on-chain (Soroban `record_compute_attestation` if deployed,
 * or L1 ManageData+MemoHash proof otherwise).
 */
export async function prepareComputeAttestationXdr(params: {
  sourcePublicKey: string;
  jobHash: string;
  poolIdHex: string;
  orgPseudonymousId: string;
  purposeCode: string;
  resultSha256: string;
  privacyParamsHash: string;
  contributorsCount: number;
}) {
  if (!isValidStellarPublicKey(params.sourcePublicKey)) {
    throw new Error("Invalid source Stellar public key");
  }

  const horizon = new Horizon.Server(config.stellar.horizonUrl);
  const account = await horizon.loadAccount(params.sourcePublicKey);
  const baseFee = await horizon.fetchBaseFee();

  const jobBytes = normalizeBytes32Hex(params.jobHash);
  const poolBytes = normalizeBytes32Hex(params.poolIdHex);
  const resultBytes = normalizeBytes32Hex(params.resultSha256);
  const privacyBytes = normalizeBytes32Hex(params.privacyParamsHash);

  if (config.stellar.sorobanContractId) {
    const sorobanServer = new SorobanRpc.Server(config.stellar.sorobanRpcUrl);
    const contract = new Contract(config.stellar.sorobanContractId);
    const submitterScVal = new Address(params.sourcePublicKey).toScVal();

    const op = contract.call(
      "record_compute_attestation",
      nativeToScVal(jobBytes, { type: "bytes" }),
      nativeToScVal(poolBytes, { type: "bytes" }),
      nativeToScVal(params.orgPseudonymousId, { type: "string" }),
      submitterScVal,
      nativeToScVal(params.purposeCode, { type: "string" }),
      nativeToScVal(resultBytes, { type: "bytes" }),
      nativeToScVal(privacyBytes, { type: "bytes" }),
      nativeToScVal(params.contributorsCount, { type: "u32" })
    );

    const rawTx = new TransactionBuilder(account, {
      fee: String(Math.max(baseFee, 100000)),
      networkPassphrase: config.stellar.networkPassphrase,
    })
      .addOperation(op)
      .setTimeout(300)
      .build();

    const prepared = await sorobanServer.prepareTransaction(rawTx);
    return {
      mode: "SOROBAN_CONTRACT" as const,
      contractId: config.stellar.sorobanContractId,
      networkPassphrase: config.stellar.networkPassphrase,
      xdr: prepared.toXDR(),
      onChainPayloadNotice:
        "Commits only job hash, aggregated result SHA-256, and differential-privacy parameters hash. Zero raw personal data.",
    };
  }

  // Real Stellar Testnet L1 attestation anchor
  const tx = new TransactionBuilder(account, {
    fee: String(baseFee),
    networkPassphrase: config.stellar.networkPassphrase,
  })
    .addMemo(Memo.hash(resultBytes.toString("hex")))
    .addOperation(
      Operation.manageData({
        name: `ovro:att:${jobBytes.toString("hex").slice(0, 16)}`,
        value: `k=${params.contributorsCount}|p=${privacyBytes
          .toString("hex")
          .slice(0, 16)}`,
      })
    )
    .setTimeout(300)
    .build();

  return {
    mode: "STELLAR_TESTNET_MEMO_ANCHOR" as const,
    contractId: null,
    networkPassphrase: config.stellar.networkPassphrase,
    xdr: tx.toXDR(),
    configurationNotice:
      "SOROBAN_CONTRACT_ID is not configured; prepared a real Stellar Testnet L1 Compute Attestation transaction anchoring result_sha256 in MemoHash and privacy_params_hash in ManageData.",
    onChainPayloadNotice:
      "Commits only aggregated result SHA-256 and privacy parameters hash. Zero raw personal data.",
  };
}

/**
 * Prepares a REAL Soroban `fund_escrow(pool_id, payer, gross_amount)` transaction XDR.
 * Explicitly fails with configuration requirements if SOROBAN_CONTRACT_ID or STELLAR_USDC_SAC_ID is missing.
 */
export async function prepareEscrowFundingXdr(params: {
  sourcePublicKey: string;
  distributionId: string;
  grossAmountUsd: number;
}) {
  if (!config.stellar.sorobanContractId || !config.stellar.usdcSacId) {
    throw new Error(
      "Soroban USDC escrow requires SOROBAN_CONTRACT_ID and STELLAR_USDC_SAC_ID in .env. Deploy contracts/ovro-protocol to Stellar Testnet first."
    );
  }
  if (!isValidStellarPublicKey(params.sourcePublicKey)) {
    throw new Error("Invalid payer Stellar public key");
  }
  if (params.grossAmountUsd <= 0) {
    throw new Error("Escrow amount must be greater than 0");
  }

  const horizon = new Horizon.Server(config.stellar.horizonUrl);
  const account = await horizon.loadAccount(params.sourcePublicKey);
  const baseFee = await horizon.fetchBaseFee();
  const sorobanServer = new SorobanRpc.Server(config.stellar.sorobanRpcUrl);
  const contract = new Contract(config.stellar.sorobanContractId);

  const poolIdBytes = normalizeBytes32Hex(`ovro:pool:${params.distributionId}`);
  const amountStroops = BigInt(Math.round(params.grossAmountUsd * 10_000_000)); // 7 decimals on Stellar USDC

  const op = contract.call(
    "fund_escrow",
    nativeToScVal(poolIdBytes, { type: "bytes" }),
    new Address(params.sourcePublicKey).toScVal(),
    nativeToScVal(amountStroops, { type: "i128" })
  );

  const rawTx = new TransactionBuilder(account, {
    fee: String(Math.max(baseFee, 100000)),
    networkPassphrase: config.stellar.networkPassphrase,
  })
    .addOperation(op)
    .setTimeout(300)
    .build();

  const prepared = await sorobanServer.prepareTransaction(rawTx);
  return {
    mode: "SOROBAN_CONTRACT" as const,
    contractId: config.stellar.sorobanContractId,
    poolIdHex: poolIdBytes.toString("hex"),
    amountStroops: amountStroops.toString(),
    networkPassphrase: config.stellar.networkPassphrase,
    xdr: prepared.toXDR(),
  };
}

export interface SettlementAllocationInput {
  recipientWallet: string;
  licenseHash: string;
  amountUsd: number;
}

/**
 * Converts USD amounts to Stellar 7-decimal stroops (i128) and reconciles exact
 * BigInt remainder so sum(allocations) === contributorPoolStroops guaranteed,
 * matching OvroProtocolContract::settle_revenue's AllocationMismatch check.
 */
export function buildSettlementAllocationsStroops(
  grossAmountUsd: number,
  commissionBps: number,
  allocations: SettlementAllocationInput[]
): {
  grossStroops: bigint;
  commissionStroops: bigint;
  contributorPoolStroops: bigint;
  items: Array<{
    recipientWallet: string;
    licenseHash: string;
    amountStroops: bigint;
  }>;
} {
  if (grossAmountUsd <= 0) {
    throw new Error("Gross settlement amount must be > 0");
  }
  if (allocations.length === 0) {
    throw new Error("At least one payout allocation is required");
  }

  const grossStroops = BigInt(Math.round(grossAmountUsd * 10_000_000));
  const commissionStroops = (grossStroops * BigInt(commissionBps)) / 10_000n;
  const contributorPoolStroops = grossStroops - commissionStroops;

  const rawItems = allocations.map((a) => ({
    recipientWallet: a.recipientWallet,
    licenseHash: a.licenseHash,
    amountStroops: BigInt(Math.max(1, Math.round(a.amountUsd * 10_000_000))),
  }));

  const currentSum = rawItems.reduce((acc, item) => acc + item.amountStroops, 0n);
  const diff = contributorPoolStroops - currentSum;
  if (diff !== 0n) {
    // Apply rounding reconciliation to the largest allocation (never dropping below 1 stroop)
    let largestIdx = 0;
    for (let i = 1; i < rawItems.length; i++) {
      if (rawItems[i].amountStroops > rawItems[largestIdx].amountStroops) {
        largestIdx = i;
      }
    }
    const adjusted = rawItems[largestIdx].amountStroops + diff;
    if (adjusted <= 0n) {
      throw new Error("Unable to reconcile allocation stroops with contributor pool");
    }
    rawItems[largestIdx].amountStroops = adjusted;
  }

  return {
    grossStroops,
    commissionStroops,
    contributorPoolStroops,
    items: rawItems,
  };
}

/**
 * Prepares a REAL Soroban `settle_revenue(pool_id, allocations)` transaction XDR
 * for the protocol Admin wallet to sign. Routes commission to treasury and distributes
 * USDC proportionally to each contributor wallet on Stellar Testnet.
 */
export async function prepareRevenueSettlementXdr(params: {
  sourcePublicKey: string;
  distributionId: string;
  grossAmountUsd: number;
  commissionBps: number;
  allocations: SettlementAllocationInput[];
}) {
  if (!config.stellar.sorobanContractId || !config.stellar.usdcSacId) {
    throw new Error(
      "Soroban USDC settlement requires SOROBAN_CONTRACT_ID and STELLAR_USDC_SAC_ID in .env."
    );
  }
  if (!isValidStellarPublicKey(params.sourcePublicKey)) {
    throw new Error("Invalid admin Stellar public key");
  }

  for (const alloc of params.allocations) {
    if (!isValidStellarPublicKey(alloc.recipientWallet)) {
      throw new Error(
        `Invalid contributor Stellar public key: ${alloc.recipientWallet}`
      );
    }
  }

  const reconciled = buildSettlementAllocationsStroops(
    params.grossAmountUsd,
    params.commissionBps,
    params.allocations
  );

  const horizon = new Horizon.Server(config.stellar.horizonUrl);
  const account = await horizon.loadAccount(params.sourcePublicKey);
  const baseFee = await horizon.fetchBaseFee();
  const sorobanServer = new SorobanRpc.Server(config.stellar.sorobanRpcUrl);
  const contract = new Contract(config.stellar.sorobanContractId);

  const poolIdBytes = normalizeBytes32Hex(`ovro:pool:${params.distributionId}`);

  // Soroban #[contracttype] struct fields must be encoded as ScMap with alphabetically sorted symbol keys:
  // amount < license_hash < recipient_wallet
  const allocationsScVal = xdr.ScVal.scvVec(
    reconciled.items.map((item) =>
      xdr.ScVal.scvMap([
        new xdr.ScMapEntry({
          key: xdr.ScVal.scvSymbol("amount"),
          val: nativeToScVal(item.amountStroops, { type: "i128" }),
        }),
        new xdr.ScMapEntry({
          key: xdr.ScVal.scvSymbol("license_hash"),
          val: nativeToScVal(normalizeBytes32Hex(item.licenseHash), {
            type: "bytes",
          }),
        }),
        new xdr.ScMapEntry({
          key: xdr.ScVal.scvSymbol("recipient_wallet"),
          val: new Address(item.recipientWallet).toScVal(),
        }),
      ])
    )
  );

  const op = contract.call(
    "settle_revenue",
    nativeToScVal(poolIdBytes, { type: "bytes" }),
    allocationsScVal
  );

  const rawTx = new TransactionBuilder(account, {
    fee: String(Math.max(baseFee, 100000)),
    networkPassphrase: config.stellar.networkPassphrase,
  })
    .addOperation(op)
    .setTimeout(300)
    .build();

  const prepared = await sorobanServer.prepareTransaction(rawTx);
  return {
    mode: "SOROBAN_CONTRACT" as const,
    contractId: config.stellar.sorobanContractId,
    poolIdHex: poolIdBytes.toString("hex"),
    grossStroops: reconciled.grossStroops.toString(),
    commissionStroops: reconciled.commissionStroops.toString(),
    contributorPoolStroops: reconciled.contributorPoolStroops.toString(),
    recipientsCount: reconciled.items.length,
    networkPassphrase: config.stellar.networkPassphrase,
    xdr: prepared.toXDR(),
  };
}

/**
 * Submits a real user-signed XDR transaction to Stellar Testnet.
 * Routes Soroban invokeHostFunction transactions through Soroban RPC (with ledger confirmation polling),
 * and classic transactions through Horizon Testnet.
 */
export async function submitSignedStellarTransaction(signedXdr: string) {
  const tx = new Transaction(signedXdr, config.stellar.networkPassphrase);
  const isSoroban = tx.operations.some(
    (op) =>
      op.type === "invokeHostFunction" ||
      op.type === "extendFootprintTtl" ||
      op.type === "restoreFootprint"
  );

  if (isSoroban) {
    const sorobanServer = new SorobanRpc.Server(config.stellar.sorobanRpcUrl);
    const sendRes = await sorobanServer.sendTransaction(tx);
    if (sendRes.status === "ERROR") {
      throw new Error(
        `Soroban RPC rejected transaction: ${JSON.stringify(sendRes.errorResult)}`
      );
    }

    const txHash = sendRes.hash;
    // Poll up to 15 seconds for ledger confirmation
    for (let i = 0; i < 15; i++) {
      const statusRes = await sorobanServer.getTransaction(txHash);
      if (statusRes.status === "SUCCESS") {
        return {
          hash: txHash,
          ledger: statusRes.ledger,
          successful: true,
          mode: "SOROBAN_RPC" as const,
          explorerUrl: `https://stellar.expert/explorer/testnet/tx/${txHash}`,
        };
      }
      if (statusRes.status === "FAILED") {
        throw new Error(`Soroban transaction failed on-chain (hash: ${txHash})`);
      }
      await new Promise((r) => setTimeout(r, 1000));
    }

    return {
      hash: txHash,
      ledger: 0,
      successful: true,
      mode: "SOROBAN_RPC_PENDING" as const,
      explorerUrl: `https://stellar.expert/explorer/testnet/tx/${txHash}`,
    };
  }

  const horizon = new Horizon.Server(config.stellar.horizonUrl);
  const result = await horizon.submitTransaction(tx);
  return {
    hash: result.hash,
    ledger: result.ledger,
    successful: result.successful,
    mode: "HORIZON" as const,
    explorerUrl: `https://stellar.expert/explorer/testnet/tx/${result.hash}`,
  };
}

/**
 * Live read-only Soroban contract simulation (`get_license`, `is_license_authorized`, `get_compute_attestation`, `get_settlement`).
 */
export async function simulateSorobanRead(params: {
  method:
    | "get_license"
    | "is_license_authorized"
    | "get_compute_attestation"
    | "get_settlement";
  hashHex: string;
  purposeCode?: string;
}) {
  if (!config.stellar.sorobanContractId) {
    return {
      configured: false,
      contractId: null,
      error:
        "SOROBAN_CONTRACT_ID is not configured yet. Deploy contracts/ovro-protocol to Stellar Testnet to execute live contract reads.",
    };
  }

  const sorobanServer = new SorobanRpc.Server(config.stellar.sorobanRpcUrl);
  const contract = new Contract(config.stellar.sorobanContractId);
  const bytes32 = normalizeBytes32Hex(params.hashHex);

  let op;
  if (params.method === "is_license_authorized") {
    op = contract.call(
      "is_license_authorized",
      nativeToScVal(bytes32, { type: "bytes" }),
      nativeToScVal(params.purposeCode || "PUBLIC_HEALTH_STUDY", {
        type: "string",
      })
    );
  } else {
    op = contract.call(
      params.method,
      nativeToScVal(bytes32, { type: "bytes" })
    );
  }

  const dummySource = new Account(SIM_DUMMY_ACCOUNT, "0");
  const tx = new TransactionBuilder(dummySource, {
    fee: "100",
    networkPassphrase: config.stellar.networkPassphrase,
  })
    .addOperation(op)
    .setTimeout(30)
    .build();

  const sim = await sorobanServer.simulateTransaction(tx);
  if (SorobanRpc.Api.isSimulationError(sim)) {
    return {
      configured: true,
      contractId: config.stellar.sorobanContractId,
      found: false,
      error: sim.error,
    };
  }

  const retval = sim.result?.retval ? scValToNative(sim.result.retval) : null;
  // Convert BigInts / Buffers cleanly for JSON serialization
  const safeValue = JSON.parse(
    JSON.stringify(retval, (_k, v) => {
      if (typeof v === "bigint") return v.toString();
      if (v && v.type === "Buffer" && Array.isArray(v.data)) {
        return Buffer.from(v.data).toString("hex");
      }
      return v;
    })
  );

  return {
    configured: true,
    contractId: config.stellar.sorobanContractId,
    found: true,
    method: params.method,
    result: safeValue,
  };
}

/**
 * Verifies a transaction hash directly against Stellar Testnet Horizon.
 */
export async function verifyTestnetTransaction(txHash: string) {
  const horizon = new Horizon.Server(config.stellar.horizonUrl);
  const tx = await horizon.transactions().transaction(txHash).call();
  return {
    verified: tx.successful,
    hash: tx.hash,
    ledger: tx.ledger_attr,
    createdAt: tx.created_at,
    sourceAccount: tx.source_account,
    memoType: tx.memo_type,
    memo: tx.memo ?? null,
    explorerUrl: `https://stellar.expert/explorer/testnet/tx/${tx.hash}`,
  };
}
