import dotenv from "dotenv";
import path from "path";
import crypto from "crypto";

dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });
dotenv.config();

const isProd = process.env.NODE_ENV === "production";

function resolveSecret(envName: string, devFallback: string): string {
  const value = process.env[envName];
  if (value && value.trim().length > 0) {
    return value.trim();
  }
  if (isProd) {
    throw new Error(`Missing required production secret: ${envName}`);
  }
  return devFallback;
}

const rawVaultKey = resolveSecret(
  "VAULT_ENCRYPTION_KEY",
  "4f76726f5661756c744465764b65793230323653656375726541455332353621"
);

// Derive a deterministic 32-byte key if user supplied non-64-hex string in dev
export const vaultEncryptionKeyBuffer: Buffer = /^[0-9a-fA-F]{64}$/.test(rawVaultKey)
  ? Buffer.from(rawVaultKey, "hex")
  : crypto.createHash("sha256").update(rawVaultKey).digest();

export const config = {
  nodeEnv: process.env.NODE_ENV || "development",
  isProd,
  port: Number(process.env.PORT || process.env.API_PORT || 4000),
  corsOrigin: process.env.CORS_ORIGIN || "http://localhost:3000",
  corsOrigins: (process.env.CORS_ORIGIN || "http://localhost:3000")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean),
  databaseUrl: process.env.DATABASE_URL || "pglite://./data/pgdata",
  jwtSecret: resolveSecret(
    "JWT_SECRET",
    "ovro-dev-jwt-secret-change-in-production-32bytes-minimum"
  ),
  pseudonymSalt: resolveSecret(
    "PSEUDONYM_SALT",
    "ovro-dev-pseudonym-salt-change-in-production"
  ),
  vaultStorageDir: path.resolve(
    process.cwd(),
    process.env.VAULT_STORAGE_DIR || "./storage/vault"
  ),
  pythonBin:
    process.env.PYTHON_BIN || (process.platform === "win32" ? "python" : "python3"),
  computeWorkerPath: path.resolve(
    process.cwd(),
    "../../workers/compute-worker/worker.py"
  ),
  computeTimeoutMs: Number(process.env.COMPUTE_TIMEOUT_MS || 15000),
  computeDefaultKAnonymity: Number(process.env.COMPUTE_DEFAULT_K_ANONYMITY || 5),
  computeDefaultEpsilon: Number(process.env.COMPUTE_DEFAULT_EPSILON || 1.5),
  stellar: {
    network: process.env.STELLAR_NETWORK || "TESTNET",
    networkPassphrase:
      process.env.STELLAR_NETWORK_PASSPHRASE ||
      "Test SDF Network ; September 2015",
    horizonUrl:
      process.env.STELLAR_HORIZON_URL || "https://horizon-testnet.stellar.org",
    sorobanRpcUrl:
      process.env.STELLAR_SOROBAN_RPC_URL ||
      "https://soroban-testnet.stellar.org",
    sorobanContractId: (process.env.SOROBAN_CONTRACT_ID || "").trim(),
    usdcIssuer: (
      process.env.STELLAR_USDC_ISSUER ||
      "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
    ).trim(),
    usdcSacId: (process.env.STELLAR_USDC_SAC_ID || "").trim(),
    treasuryPublicKey: (process.env.STELLAR_TREASURY_PUBLIC_KEY || "").trim(),
  },
};
