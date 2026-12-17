import fs from "fs";
import path from "path";
import { Pool } from "pg";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePg, NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite, PgliteDatabase } from "drizzle-orm/pglite";
import { config } from "../config/env";
import * as schema from "./schema";

export type OvroDb =
  | NodePgDatabase<typeof schema>
  | PgliteDatabase<typeof schema>;

let dbInstance: OvroDb | null = null;
let rawExecutor: ((sql: string) => Promise<void>) | null = null;
let dbMode: "postgres" | "pglite" = "pglite";
let pgliteClient: PGlite | null = null;
let pgPool: Pool | null = null;

export const INIT_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL,
  pseudonymous_id TEXT NOT NULL UNIQUE,
  stellar_public_key TEXT,
  organization_name TEXT,
  organization_domain TEXT,
  kyb_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS users_role_idx ON users(role);

CREATE TABLE IF NOT EXISTS datasets (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  record_count INTEGER NOT NULL,
  quality_score DOUBLE PRECISION NOT NULL,
  freshness_score DOUBLE PRECISION NOT NULL,
  estimated_value_usd DOUBLE PRECISION NOT NULL,
  permissions JSONB NOT NULL,
  storage_object_key TEXT NOT NULL,
  encrypted_ciphertext TEXT,
  encryption_iv TEXT NOT NULL,
  encryption_auth_tag TEXT NOT NULL,
  content_sha256 TEXT NOT NULL,
  is_synthetic BOOLEAN NOT NULL DEFAULT TRUE,
  schema_summary JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS datasets_owner_idx ON datasets(owner_id);
CREATE INDEX IF NOT EXISTS datasets_category_idx ON datasets(category);

CREATE TABLE IF NOT EXISTS data_requests (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  cohort_criteria JSONB NOT NULL,
  required_sample_size INTEGER NOT NULL,
  usage_purpose TEXT NOT NULL,
  duration_days INTEGER NOT NULL,
  budget_usd DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS data_requests_org_idx ON data_requests(organization_id);
CREATE INDEX IF NOT EXISTS data_requests_category_idx ON data_requests(category);

CREATE TABLE IF NOT EXISTS licenses (
  id TEXT PRIMARY KEY,
  license_hash TEXT NOT NULL UNIQUE,
  request_id TEXT REFERENCES data_requests(id) ON DELETE SET NULL,
  dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  usage_purpose TEXT NOT NULL,
  payment_amount_usd DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  starts_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  revocation_reason TEXT,
  stellar_tx_hash TEXT,
  soroban_license_id TEXT,
  chain_status TEXT NOT NULL DEFAULT 'NOT_ANCHORED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS licenses_owner_idx ON licenses(owner_id);
CREATE INDEX IF NOT EXISTS licenses_org_idx ON licenses(organization_id);
CREATE INDEX IF NOT EXISTS licenses_status_idx ON licenses(status);

CREATE TABLE IF NOT EXISTS consent_records (
  id TEXT PRIMARY KEY,
  license_id TEXT NOT NULL REFERENCES licenses(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  purpose TEXT NOT NULL,
  consent_hash TEXT NOT NULL,
  notes TEXT,
  stellar_tx_hash TEXT,
  chain_status TEXT NOT NULL DEFAULT 'NOT_ANCHORED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS consent_license_idx ON consent_records(license_id);

CREATE TABLE IF NOT EXISTS compute_jobs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id TEXT REFERENCES data_requests(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  analysis_type TEXT NOT NULL,
  usage_purpose TEXT NOT NULL,
  privacy_config JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'QUEUED',
  authorized_license_ids JSONB NOT NULL,
  rejected_licenses JSONB NOT NULL,
  aggregated_result JSONB,
  privacy_report JSONB,
  job_hash TEXT,
  result_sha256 TEXT,
  privacy_params_hash TEXT,
  stellar_tx_hash TEXT,
  chain_status TEXT NOT NULL DEFAULT 'NOT_ANCHORED',
  error_message TEXT,
  worker_duration_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);
ALTER TABLE compute_jobs ADD COLUMN IF NOT EXISTS job_hash TEXT;
ALTER TABLE compute_jobs ADD COLUMN IF NOT EXISTS result_sha256 TEXT;
ALTER TABLE compute_jobs ADD COLUMN IF NOT EXISTS privacy_params_hash TEXT;
ALTER TABLE compute_jobs ADD COLUMN IF NOT EXISTS stellar_tx_hash TEXT;
ALTER TABLE compute_jobs ADD COLUMN IF NOT EXISTS chain_status TEXT NOT NULL DEFAULT 'NOT_ANCHORED';
CREATE INDEX IF NOT EXISTS compute_jobs_org_idx ON compute_jobs(organization_id);

CREATE TABLE IF NOT EXISTS revenue_configs (
  id TEXT PRIMARY KEY,
  platform_commission_bps INTEGER NOT NULL DEFAULT 1200,
  quality_weight DOUBLE PRECISION NOT NULL DEFAULT 0.35,
  quantity_weight DOUBLE PRECISION NOT NULL DEFAULT 0.25,
  freshness_weight DOUBLE PRECISION NOT NULL DEFAULT 0.2,
  relevance_weight DOUBLE PRECISION NOT NULL DEFAULT 0.2,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS revenue_distributions (
  id TEXT PRIMARY KEY,
  compute_job_id TEXT REFERENCES compute_jobs(id) ON DELETE SET NULL,
  request_id TEXT REFERENCES data_requests(id) ON DELETE SET NULL,
  organization_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  gross_amount_usd DOUBLE PRECISION NOT NULL,
  platform_commission_bps INTEGER NOT NULL,
  platform_commission_usd DOUBLE PRECISION NOT NULL,
  contributor_pool_usd DOUBLE PRECISION NOT NULL,
  settlement_asset TEXT NOT NULL DEFAULT 'USDC',
  stellar_tx_hash TEXT,
  chain_status TEXT NOT NULL DEFAULT 'CONFIG_REQUIRED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS rev_dist_org_idx ON revenue_distributions(organization_id);

CREATE TABLE IF NOT EXISTS payout_entries (
  id TEXT PRIMARY KEY,
  distribution_id TEXT NOT NULL REFERENCES revenue_distributions(id) ON DELETE CASCADE,
  recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  license_id TEXT NOT NULL REFERENCES licenses(id) ON DELETE CASCADE,
  dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
  weight_score DOUBLE PRECISION NOT NULL,
  share_pct DOUBLE PRECISION NOT NULL,
  quality_factor DOUBLE PRECISION NOT NULL,
  quantity_factor DOUBLE PRECISION NOT NULL,
  freshness_factor DOUBLE PRECISION NOT NULL,
  relevance_factor DOUBLE PRECISION NOT NULL,
  amount_usd DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL DEFAULT 'SETTLED_LEDGER',
  stellar_tx_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS payout_recipient_idx ON payout_entries(recipient_id);
CREATE INDEX IF NOT EXISTS payout_dist_idx ON payout_entries(distribution_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  metadata JSONB,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS audit_created_idx ON audit_logs(created_at);
ALTER TABLE datasets ADD COLUMN IF NOT EXISTS encrypted_ciphertext TEXT;
`;

export async function initDatabase(overrideUrl?: string): Promise<OvroDb> {
  if (dbInstance) return dbInstance;

  const url = overrideUrl ?? config.databaseUrl;

  if (url.startsWith("postgres://") || url.startsWith("postgresql://")) {
    dbMode = "postgres";
    const isLocalPg =
      url.includes("localhost") || url.includes("127.0.0.1");
    pgPool = new Pool({
      connectionString: url,
      ssl: isLocalPg ? false : { rejectUnauthorized: false },
      max: process.env.VERCEL ? 3 : 10,
    });
    dbInstance = drizzlePg(pgPool, { schema });
    rawExecutor = async (sql: string) => {
      await pgPool!.query(sql);
    };
  } else {
    dbMode = "pglite";
    const isMemory = url === "pglite://memory" || url === "memory";
    if (isMemory) {
      pgliteClient = new PGlite();
    } else {
      const rawPath = url.replace(/^pglite:\/\//, "");
      const resolvedPath = path.resolve(process.cwd(), rawPath);
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
      pgliteClient = new PGlite(resolvedPath);
    }
    await pgliteClient.waitReady;
    dbInstance = drizzlePglite(pgliteClient, { schema });
    rawExecutor = async (sql: string) => {
      await pgliteClient!.exec(sql);
    };
  }

  await rawExecutor(INIT_SQL);
  return dbInstance;
}

export function getDb(): OvroDb {
  if (!dbInstance) {
    throw new Error("Database not initialized. Call initDatabase() first.");
  }
  return dbInstance;
}

export function getDbMode(): "postgres" | "pglite" {
  return dbMode;
}

export async function closeDatabase(): Promise<void> {
  if (pgliteClient) {
    await pgliteClient.close();
    pgliteClient = null;
  }
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  dbInstance = null;
  rawExecutor = null;
}
