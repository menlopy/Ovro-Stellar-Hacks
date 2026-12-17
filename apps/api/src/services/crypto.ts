import crypto from "crypto";
import fs from "fs";
import path from "path";
import { config, vaultEncryptionKeyBuffer } from "../config/env";

// --- Password Hashing (node:crypto scrypt, zero native deps) ---
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, "hex");
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

// --- Pseudonymous On-Chain Identifiers (No PII) ---
export function generatePseudonymousId(userId: string): string {
  const digest = crypto
    .createHmac("sha256", config.pseudonymSalt)
    .update(`ovro:user:${userId}`)
    .digest("hex");
  return `ovro_pid_${digest.slice(0, 32)}`;
}

export function computeLicenseHash(input: {
  licenseId: string;
  ownerPseudonymousId: string;
  orgPseudonymousId: string;
  datasetSha256: string;
  usagePurpose: string;
  expiresAtIso: string;
}): string {
  return crypto
    .createHash("sha256")
    .update(
      [
        input.licenseId,
        input.ownerPseudonymousId,
        input.orgPseudonymousId,
        input.datasetSha256,
        input.usagePurpose,
        input.expiresAtIso,
      ].join("|")
    )
    .digest("hex");
}

export function computeConsentHash(input: {
  licenseHash: string;
  ownerPseudonymousId: string;
  action: string;
  purpose: string;
  timestampIso: string;
}): string {
  return crypto
    .createHash("sha256")
    .update(
      [
        input.licenseHash,
        input.ownerPseudonymousId,
        input.action,
        input.purpose,
        input.timestampIso,
      ].join("|")
    )
    .digest("hex");
}

// --- Encrypted Vault Object Storage (AES-256-GCM) ---
export interface EncryptedObjectResult {
  storageObjectKey: string;
  encryptedCiphertext: string;
  encryptionIv: string;
  encryptionAuthTag: string;
  contentSha256: string;
  byteSize: number;
}

export function encryptAndStoreDataset(
  datasetId: string,
  records: Record<string, unknown>[],
  storageDirOverride?: string
): EncryptedObjectResult {
  const storageDir = storageDirOverride || config.vaultStorageDir;

  const plaintext = Buffer.from(JSON.stringify(records), "utf8");
  const contentSha256 = crypto
    .createHash("sha256")
    .update(plaintext)
    .digest("hex");

  const iv = crypto.randomBytes(12); // 96-bit GCM nonce
  const cipher = crypto.createCipheriv("aes-256-gcm", vaultEncryptionKeyBuffer, iv);
  cipher.setAAD(Buffer.from(`ovro:dataset:${datasetId}`, "utf8"));

  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const objectKey = `${datasetId}.enc.bin`;
  try {
    fs.mkdirSync(storageDir, { recursive: true });
    const filePath = path.join(storageDir, objectKey);
    fs.writeFileSync(filePath, ciphertext, { mode: 0o600 });
  } catch {
    // In read-only serverless environments (e.g. Vercel), encrypted ciphertext is persisted in PostgreSQL
  }

  return {
    storageObjectKey: objectKey,
    encryptedCiphertext: ciphertext.toString("base64"),
    encryptionIv: iv.toString("hex"),
    encryptionAuthTag: authTag.toString("hex"),
    contentSha256,
    byteSize: ciphertext.length,
  };
}

export function decryptStoredDataset(
  datasetId: string,
  storageObjectKey: string,
  encryptionIvHex: string,
  encryptionAuthTagHex: string,
  storageDirOverride?: string,
  encryptedCiphertextBase64?: string | null
): Record<string, unknown>[] {
  const storageDir = storageDirOverride || config.vaultStorageDir;
  const safeName = path.basename(storageObjectKey);
  const filePath = path.join(storageDir, safeName);

  let ciphertext: Buffer;
  if (fs.existsSync(filePath)) {
    ciphertext = fs.readFileSync(filePath);
  } else if (encryptedCiphertextBase64) {
    ciphertext = Buffer.from(encryptedCiphertextBase64, "base64");
  } else {
    throw new Error(`Encrypted vault object missing for dataset ${datasetId}`);
  }
  const iv = Buffer.from(encryptionIvHex, "hex");
  const authTag = Buffer.from(encryptionAuthTagHex, "hex");

  const decipher = crypto.createDecipheriv("aes-256-gcm", vaultEncryptionKeyBuffer, iv);
  decipher.setAAD(Buffer.from(`ovro:dataset:${datasetId}`, "utf8"));
  decipher.setAuthTag(authTag);

  const plaintext = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");

  return JSON.parse(plaintext) as Record<string, unknown>[];
}

export function deleteEncryptedDatasetObject(
  storageObjectKey: string,
  storageDirOverride?: string
): void {
  const storageDir = storageDirOverride || config.vaultStorageDir;
  const filePath = path.join(storageDir, path.basename(storageObjectKey));
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}
