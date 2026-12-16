import { v4 as uuidv4 } from "uuid";
import { eq } from "drizzle-orm";
import { getDb } from "../db";
import {
  revenueConfigs,
  revenueDistributions,
  payoutEntries,
} from "../db/schema";
import { config } from "../config/env";

export interface RevenueWeightsConfig {
  id: string;
  platformCommissionBps: number;
  qualityWeight: number;
  quantityWeight: number;
  freshnessWeight: number;
  relevanceWeight: number;
}

export interface ContributorMetricInput {
  recipientId: string;
  licenseId: string;
  datasetId: string;
  qualityScore: number; // 0..100
  recordCount: number;
  freshnessScore: number; // 0..100
  relevanceScore: number; // 0..100 (e.g. exact category + purpose + cohort match)
}

export interface ComputedPayoutBreakdown {
  grossAmountUsd: number;
  platformCommissionBps: number;
  platformCommissionUsd: number;
  contributorPoolUsd: number;
  entries: Array<{
    recipientId: string;
    licenseId: string;
    datasetId: string;
    qualityFactor: number;
    quantityFactor: number;
    freshnessFactor: number;
    relevanceFactor: number;
    weightScore: number;
    sharePct: number;
    amountUsd: number;
  }>;
}

export const DEFAULT_REVENUE_CONFIG: RevenueWeightsConfig = {
  id: "default",
  platformCommissionBps: 1200, // 12%
  qualityWeight: 0.35,
  quantityWeight: 0.25,
  freshnessWeight: 0.2,
  relevanceWeight: 0.2,
};

export async function getActiveRevenueConfig(): Promise<RevenueWeightsConfig> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(revenueConfigs)
    .where(eq(revenueConfigs.id, "default"))
    .limit(1);

  if (existing) {
    return existing;
  }

  await db.insert(revenueConfigs).values({
    ...DEFAULT_REVENUE_CONFIG,
    updatedBy: "system",
  });

  return DEFAULT_REVENUE_CONFIG;
}

/**
 * Deterministic, transparent Fair Revenue Engine calculation.
 * Ensures contributor payouts reconcile exactly to contributorPoolUsd to 2 decimals.
 */
export function calculateFairDistribution(
  grossAmountUsd: number,
  contributors: ContributorMetricInput[],
  weights: RevenueWeightsConfig
): ComputedPayoutBreakdown {
  if (grossAmountUsd <= 0) {
    throw new Error("Gross distribution amount must be positive");
  }
  if (contributors.length === 0) {
    throw new Error("At least one eligible contributor is required");
  }

  const weightSum =
    weights.qualityWeight +
    weights.quantityWeight +
    weights.freshnessWeight +
    weights.relevanceWeight;

  if (weightSum <= 0) {
    throw new Error("Revenue distribution weights must sum to > 0");
  }

  const normQ = weights.qualityWeight / weightSum;
  const normQty = weights.quantityWeight / weightSum;
  const normFresh = weights.freshnessWeight / weightSum;
  const normRel = weights.relevanceWeight / weightSum;

  const grossCents = Math.round(grossAmountUsd * 100);
  const commissionCents = Math.round(
    (grossCents * weights.platformCommissionBps) / 10000
  );
  const poolCents = grossCents - commissionCents;

  // Normalize quantity on a log scale relative to max contributor so huge outliers don't wipe out smaller valid contributors
  const maxLogQty = Math.max(
    1,
    ...contributors.map((c) => Math.log10(Math.max(1, c.recordCount) + 1))
  );

  const scored = contributors.map((c) => {
    const qualityFactor = Number(
      Math.max(0.05, Math.min(1, c.qualityScore / 100)).toFixed(4)
    );
    const quantityFactor = Number(
      Math.max(
        0.05,
        Math.log10(Math.max(1, c.recordCount) + 1) / maxLogQty
      ).toFixed(4)
    );
    const freshnessFactor = Number(
      Math.max(0.05, Math.min(1, c.freshnessScore / 100)).toFixed(4)
    );
    const relevanceFactor = Number(
      Math.max(0.05, Math.min(1, c.relevanceScore / 100)).toFixed(4)
    );

    const weightScore = Number(
      (
        qualityFactor * normQ +
        quantityFactor * normQty +
        freshnessFactor * normFresh +
        relevanceFactor * normRel
      ).toFixed(6)
    );

    return {
      ...c,
      qualityFactor,
      quantityFactor,
      freshnessFactor,
      relevanceFactor,
      weightScore,
    };
  });

  const totalScore = scored.reduce((acc, s) => acc + s.weightScore, 0);

  // Allocate cents with largest-remainder method so sum(entries) === poolCents exactly
  const rawAllocations = scored.map((s) => {
    const exactShare = s.weightScore / totalScore;
    const exactCents = exactShare * poolCents;
    const floorCents = Math.floor(exactCents);
    return {
      ...s,
      sharePct: Number((exactShare * 100).toFixed(2)),
      floorCents,
      remainder: exactCents - floorCents,
    };
  });

  let remainingCents =
    poolCents - rawAllocations.reduce((acc, a) => acc + a.floorCents, 0);

  const byRemainder = [...rawAllocations]
    .map((item, idx) => ({ idx, remainder: item.remainder }))
    .sort((a, b) => b.remainder - a.remainder);

  for (let i = 0; i < remainingCents; i++) {
    rawAllocations[byRemainder[i % byRemainder.length].idx].floorCents += 1;
  }

  return {
    grossAmountUsd: Number((grossCents / 100).toFixed(2)),
    platformCommissionBps: weights.platformCommissionBps,
    platformCommissionUsd: Number((commissionCents / 100).toFixed(2)),
    contributorPoolUsd: Number((poolCents / 100).toFixed(2)),
    entries: rawAllocations.map((a) => ({
      recipientId: a.recipientId,
      licenseId: a.licenseId,
      datasetId: a.datasetId,
      qualityFactor: a.qualityFactor,
      quantityFactor: a.quantityFactor,
      freshnessFactor: a.freshnessFactor,
      relevanceFactor: a.relevanceFactor,
      weightScore: a.weightScore,
      sharePct: a.sharePct,
      amountUsd: Number((a.floorCents / 100).toFixed(2)),
    })),
  };
}

export async function executeAndPersistRevenueDistribution(params: {
  computeJobId?: string | null;
  requestId?: string | null;
  organizationId: string;
  grossAmountUsd: number;
  contributors: ContributorMetricInput[];
}) {
  const db = getDb();
  const weights = await getActiveRevenueConfig();
  const breakdown = calculateFairDistribution(
    params.grossAmountUsd,
    params.contributors,
    weights
  );

  const distributionId = uuidv4();
  const chainStatus = config.stellar.sorobanContractId
    ? "PENDING_SIGNATURE"
    : "CONFIG_REQUIRED";

  await db.insert(revenueDistributions).values({
    id: distributionId,
    computeJobId: params.computeJobId ?? null,
    requestId: params.requestId ?? null,
    organizationId: params.organizationId,
    grossAmountUsd: breakdown.grossAmountUsd,
    platformCommissionBps: breakdown.platformCommissionBps,
    platformCommissionUsd: breakdown.platformCommissionUsd,
    contributorPoolUsd: breakdown.contributorPoolUsd,
    settlementAsset: "USDC",
    stellarTxHash: null,
    chainStatus,
  });

  const persistedEntries = breakdown.entries.map((entry) => ({
    id: uuidv4(),
    distributionId,
    recipientId: entry.recipientId,
    licenseId: entry.licenseId,
    datasetId: entry.datasetId,
    weightScore: entry.weightScore,
    sharePct: entry.sharePct,
    qualityFactor: entry.qualityFactor,
    quantityFactor: entry.quantityFactor,
    freshnessFactor: entry.freshnessFactor,
    relevanceFactor: entry.relevanceFactor,
    amountUsd: entry.amountUsd,
    status: "SETTLED_LEDGER",
    stellarTxHash: null,
  }));

  await db.insert(payoutEntries).values(persistedEntries);

  return {
    distributionId,
    chainStatus,
    breakdown,
    entries: persistedEntries,
  };
}
