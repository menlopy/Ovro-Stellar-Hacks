import {
  pgTable,
  text,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  jsonb,
  index,
} from "drizzle-orm/pg-core";
import type { DatasetPermissions } from "@ovro/shared";

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    displayName: text("display_name").notNull(),
    role: text("role").notNull(), // INDIVIDUAL | ORGANIZATION | ADMIN
    pseudonymousId: text("pseudonymous_id").notNull().unique(),
    stellarPublicKey: text("stellar_public_key"),
    organizationName: text("organization_name"),
    organizationDomain: text("organization_domain"),
    kybVerified: boolean("kyb_verified").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("users_role_idx").on(t.role)]
);

export const datasets = pgTable(
  "datasets",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull(),
    category: text("category").notNull(), // FITNESS | SHOPPING | MOBILITY | DIGITAL_BEHAVIOR | MEDIA
    recordCount: integer("record_count").notNull(),
    qualityScore: doublePrecision("quality_score").notNull(), // 0..100
    freshnessScore: doublePrecision("freshness_score").notNull(), // 0..100
    estimatedValueUsd: doublePrecision("estimated_value_usd").notNull(),
    permissions: jsonb("permissions").$type<DatasetPermissions>().notNull(),
    storageObjectKey: text("storage_object_key").notNull(),
    encryptedCiphertext: text("encrypted_ciphertext"),
    encryptionIv: text("encryption_iv").notNull(),
    encryptionAuthTag: text("encryption_auth_tag").notNull(),
    contentSha256: text("content_sha256").notNull(),
    isSynthetic: boolean("is_synthetic").notNull().default(true),
    schemaSummary: jsonb("schema_summary")
      .$type<{
        fields: string[];
        numericFields: string[];
        categoricalFields: string[];
        samplePreviewRedacted: Record<string, unknown>[];
      }>()
      .notNull(),
    status: text("status").notNull().default("ACTIVE"), // ACTIVE | PAUSED | ARCHIVED
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("datasets_owner_idx").on(t.ownerId),
    index("datasets_category_idx").on(t.category),
  ]
);

export const dataRequests = pgTable(
  "data_requests",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull(),
    category: text("category").notNull(),
    cohortCriteria: jsonb("cohort_criteria")
      .$type<{
        minQualityScore: number;
        region?: string;
        ageBracket?: string;
        minRecordsPerContributor: number;
      }>()
      .notNull(),
    requiredSampleSize: integer("required_sample_size").notNull(),
    usagePurpose: text("usage_purpose").notNull(),
    durationDays: integer("duration_days").notNull(),
    budgetUsd: doublePrecision("budget_usd").notNull(),
    status: text("status").notNull().default("OPEN"), // OPEN | MATCHED | FUNDED | COMPLETED | CANCELLED
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("data_requests_org_idx").on(t.organizationId),
    index("data_requests_category_idx").on(t.category),
  ]
);

export const licenses = pgTable(
  "licenses",
  {
    id: text("id").primaryKey(),
    licenseHash: text("license_hash").notNull().unique(),
    requestId: text("request_id").references(() => dataRequests.id, {
      onDelete: "set null",
    }),
    datasetId: text("dataset_id")
      .notNull()
      .references(() => datasets.id, { onDelete: "cascade" }),
    ownerId: text("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    usagePurpose: text("usage_purpose").notNull(),
    paymentAmountUsd: doublePrecision("payment_amount_usd").notNull(),
    status: text("status").notNull().default("PENDING"), // PENDING | ACTIVE | REJECTED | REVOKED | EXPIRED
    startsAt: timestamp("starts_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revocationReason: text("revocation_reason"),
    stellarTxHash: text("stellar_tx_hash"),
    sorobanLicenseId: text("soroban_license_id"),
    chainStatus: text("chain_status").notNull().default("NOT_ANCHORED"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("licenses_owner_idx").on(t.ownerId),
    index("licenses_org_idx").on(t.organizationId),
    index("licenses_status_idx").on(t.status),
  ]
);

export const consentRecords = pgTable(
  "consent_records",
  {
    id: text("id").primaryKey(),
    licenseId: text("license_id")
      .notNull()
      .references(() => licenses.id, { onDelete: "cascade" }),
    ownerId: text("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    action: text("action").notNull(), // GRANTED | REJECTED | REVOKED | RENEWED
    purpose: text("purpose").notNull(),
    consentHash: text("consent_hash").notNull(),
    notes: text("notes"),
    stellarTxHash: text("stellar_tx_hash"),
    chainStatus: text("chain_status").notNull().default("NOT_ANCHORED"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("consent_license_idx").on(t.licenseId)]
);

export const computeJobs = pgTable(
  "compute_jobs",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    requestId: text("request_id").references(() => dataRequests.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    analysisType: text("analysis_type").notNull(),
    usagePurpose: text("usage_purpose").notNull(),
    privacyConfig: jsonb("privacy_config")
      .$type<{
        minKAnonymity: number;
        epsilon: number;
        targetMetric?: string;
        groupByField?: string;
      }>()
      .notNull(),
    status: text("status").notNull().default("QUEUED"), // QUEUED | RUNNING | COMPLETED | REJECTED | FAILED
    authorizedLicenseIds: jsonb("authorized_license_ids")
      .$type<string[]>()
      .notNull(),
    rejectedLicenses: jsonb("rejected_licenses")
      .$type<Array<{ licenseId: string; reason: string }>>()
      .notNull(),
    aggregatedResult: jsonb("aggregated_result").$type<Record<string, unknown> | null>(),
    privacyReport: jsonb("privacy_report").$type<Record<string, unknown> | null>(),
    jobHash: text("job_hash"),
    resultSha256: text("result_sha256"),
    privacyParamsHash: text("privacy_params_hash"),
    stellarTxHash: text("stellar_tx_hash"),
    chainStatus: text("chain_status").notNull().default("NOT_ANCHORED"),
    errorMessage: text("error_message"),
    workerDurationMs: integer("worker_duration_ms"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [index("compute_jobs_org_idx").on(t.organizationId)]
);

export const revenueConfigs = pgTable("revenue_configs", {
  id: text("id").primaryKey(),
  platformCommissionBps: integer("platform_commission_bps").notNull().default(1200), // 12%
  qualityWeight: doublePrecision("quality_weight").notNull().default(0.35),
  quantityWeight: doublePrecision("quantity_weight").notNull().default(0.25),
  freshnessWeight: doublePrecision("freshness_weight").notNull().default(0.2),
  relevanceWeight: doublePrecision("relevance_weight").notNull().default(0.2),
  updatedBy: text("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const revenueDistributions = pgTable(
  "revenue_distributions",
  {
    id: text("id").primaryKey(),
    computeJobId: text("compute_job_id").references(() => computeJobs.id, {
      onDelete: "set null",
    }),
    requestId: text("request_id").references(() => dataRequests.id, {
      onDelete: "set null",
    }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    grossAmountUsd: doublePrecision("gross_amount_usd").notNull(),
    platformCommissionBps: integer("platform_commission_bps").notNull(),
    platformCommissionUsd: doublePrecision("platform_commission_usd").notNull(),
    contributorPoolUsd: doublePrecision("contributor_pool_usd").notNull(),
    settlementAsset: text("settlement_asset").notNull().default("USDC"),
    stellarTxHash: text("stellar_tx_hash"),
    chainStatus: text("chain_status").notNull().default("CONFIG_REQUIRED"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("rev_dist_org_idx").on(t.organizationId)]
);

export const payoutEntries = pgTable(
  "payout_entries",
  {
    id: text("id").primaryKey(),
    distributionId: text("distribution_id")
      .notNull()
      .references(() => revenueDistributions.id, { onDelete: "cascade" }),
    recipientId: text("recipient_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    licenseId: text("license_id")
      .notNull()
      .references(() => licenses.id, { onDelete: "cascade" }),
    datasetId: text("dataset_id")
      .notNull()
      .references(() => datasets.id, { onDelete: "cascade" }),
    weightScore: doublePrecision("weight_score").notNull(),
    sharePct: doublePrecision("share_pct").notNull(),
    qualityFactor: doublePrecision("quality_factor").notNull(),
    quantityFactor: doublePrecision("quantity_factor").notNull(),
    freshnessFactor: doublePrecision("freshness_factor").notNull(),
    relevanceFactor: doublePrecision("relevance_factor").notNull(),
    amountUsd: doublePrecision("amount_usd").notNull(),
    status: text("status").notNull().default("SETTLED_LEDGER"), // PENDING | SETTLED_LEDGER | SETTLED_STELLAR
    stellarTxHash: text("stellar_tx_hash"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("payout_recipient_idx").on(t.recipientId),
    index("payout_dist_idx").on(t.distributionId),
  ]
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    actorId: text("actor_id"),
    actorRole: text("actor_role"),
    action: text("action").notNull(),
    resourceType: text("resource_type").notNull(),
    resourceId: text("resource_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    ipAddress: text("ip_address"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("audit_created_idx").on(t.createdAt)]
);
