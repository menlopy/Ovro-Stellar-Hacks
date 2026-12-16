import { z } from "zod";

export const UserRoles = ["INDIVIDUAL", "ORGANIZATION", "ADMIN"] as const;
export type UserRole = (typeof UserRoles)[number];

export const DataCategories = [
  "FITNESS",
  "SHOPPING",
  "MOBILITY",
  "DIGITAL_BEHAVIOR",
  "MEDIA",
] as const;
export type DataCategory = (typeof DataCategories)[number];

export const DataCategoryLabels: Record<DataCategory, string> = {
  FITNESS: "Fitness & Activity",
  SHOPPING: "Shopping & Consumer Behavior",
  MOBILITY: "Mobility & Transit",
  DIGITAL_BEHAVIOR: "Digital Behavior",
  MEDIA: "Media Consumption",
};

export const UsagePurposes = [
  "ACADEMIC_RESEARCH",
  "AI_MODEL_TRAINING",
  "PRODUCT_ANALYTICS",
  "MARKET_INTELLIGENCE",
  "PUBLIC_HEALTH_STUDY",
  "URBAN_PLANNING",
] as const;
export type UsagePurpose = (typeof UsagePurposes)[number];

export const UsagePurposeLabels: Record<UsagePurpose, string> = {
  ACADEMIC_RESEARCH: "Academic & Scientific Research",
  AI_MODEL_TRAINING: "Privacy-Preserving AI Training",
  PRODUCT_ANALYTICS: "Product & UX Analytics",
  MARKET_INTELLIGENCE: "Aggregated Market Intelligence",
  PUBLIC_HEALTH_STUDY: "Public Health & Wellness Study",
  URBAN_PLANNING: "Urban Mobility & Infrastructure Planning",
};

export const LicenseStatuses = [
  "PENDING",
  "ACTIVE",
  "REJECTED",
  "REVOKED",
  "EXPIRED",
] as const;
export type LicenseStatus = (typeof LicenseStatuses)[number];

export const RequestStatuses = [
  "OPEN",
  "MATCHED",
  "FUNDED",
  "COMPLETED",
  "CANCELLED",
] as const;
export type RequestStatus = (typeof RequestStatuses)[number];

export const AnalysisTypes = [
  "SUMMARY_STATS",
  "COHORT_COMPARISON",
  "DISTRIBUTION_HISTOGRAM",
  "CORRELATION_MATRIX",
  "TREND_AGGREGATION",
] as const;
export type AnalysisType = (typeof AnalysisTypes)[number];

export const AnalysisTypeLabels: Record<AnalysisType, string> = {
  SUMMARY_STATS: "Summary Statistics (Mean, Median, Percentiles)",
  COHORT_COMPARISON: "Cohort Comparison Breakdown",
  DISTRIBUTION_HISTOGRAM: "Binned Distribution Histogram",
  CORRELATION_MATRIX: "Metric Correlation Matrix",
  TREND_AGGREGATION: "Time-Series Trend Aggregation",
};

export const ChainStatuses = [
  "NOT_ANCHORED",
  "CONFIG_REQUIRED",
  "PENDING_SIGNATURE",
  "ANCHORED_TESTNET",
  "FAILED",
] as const;
export type ChainStatus = (typeof ChainStatuses)[number];

export const DatasetPermissionsSchema = z.object({
  allowDiscovery: z.boolean().default(true),
  requireManualApproval: z.boolean().default(true),
  allowedPurposes: z.array(z.enum(UsagePurposes)).min(1),
  minPayoutUsd: z.number().min(0).max(100000).default(5),
  maxLicenseDays: z.number().int().min(1).max(365).default(90),
  allowDifferentialPrivacyCompute: z.boolean().default(true),
});
export type DatasetPermissions = z.infer<typeof DatasetPermissionsSchema>;

export const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  displayName: z.string().min(2).max(100),
  role: z.enum(["INDIVIDUAL", "ORGANIZATION"]),
  organizationName: z.string().min(2).max(120).optional(),
  organizationDomain: z.string().min(3).max(120).optional(),
});

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const CreateDatasetSchema = z.object({
  title: z.string().min(3).max(140),
  description: z.string().min(5).max(1000),
  category: z.enum(DataCategories),
  records: z.array(z.record(z.unknown())).min(5).max(5000).optional(),
  generateSynthetic: z.boolean().optional(),
  syntheticRecordCount: z.number().int().min(20).max(1000).optional(),
  permissions: DatasetPermissionsSchema.optional(),
});

export const UpdateDatasetPermissionsSchema = z.object({
  permissions: DatasetPermissionsSchema,
});

export const CreateDataRequestSchema = z.object({
  title: z.string().min(4).max(160),
  description: z.string().min(10).max(1500),
  category: z.enum(DataCategories),
  cohortCriteria: z
    .object({
      minQualityScore: z.number().min(0).max(100).default(60),
      region: z.string().max(80).optional(),
      ageBracket: z.string().max(40).optional(),
      minRecordsPerContributor: z.number().int().min(5).default(20),
    })
    .default({ minQualityScore: 60, minRecordsPerContributor: 20 }),
  requiredSampleSize: z.number().int().min(1).max(10000),
  usagePurpose: z.enum(UsagePurposes),
  durationDays: z.number().int().min(1).max(365),
  budgetUsd: z.number().min(10).max(1000000),
  datasetIds: z.array(z.string().uuid()).optional(),
});

export const RevokeLicenseSchema = z.object({
  reason: z.string().min(3).max(500),
});

export const CreateComputeJobSchema = z.object({
  requestId: z.string().uuid().optional(),
  licenseIds: z.array(z.string().uuid()).min(1),
  title: z.string().min(4).max(160),
  analysisType: z.enum(AnalysisTypes),
  usagePurpose: z.enum(UsagePurposes),
  targetMetric: z.string().min(1).max(80).optional(),
  groupByField: z.string().min(1).max(80).optional(),
  minKAnonymity: z.number().int().min(1).max(50).default(5),
  epsilon: z.number().min(0.1).max(10).default(1.5),
  grossBudgetUsd: z.number().min(1).max(1000000).optional(),
});

export const UpdateRevenueConfigSchema = z.object({
  platformCommissionBps: z.number().int().min(0).max(3000),
  qualityWeight: z.number().min(0).max(1),
  quantityWeight: z.number().min(0).max(1),
  freshnessWeight: z.number().min(0).max(1),
  relevanceWeight: z.number().min(0).max(1),
});
