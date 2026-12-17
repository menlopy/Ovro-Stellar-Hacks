import crypto from "crypto";
import type { AnalysisType } from "@ovro/shared";

const PII_PATTERN =
  /(email|phone|ssn|passport|address|full_?name|first_?name|last_?name|ip_?address|credit_?card|iban|dob|birth)/i;

export interface FallbackWorkerPayload {
  jobId: string;
  analysisType: AnalysisType;
  targetMetric?: string;
  groupByField?: string;
  minKAnonymity: number;
  epsilon: number;
  datasets: Array<{
    datasetId: string;
    contributorHash: string;
    category: string;
    records: Record<string, unknown>[];
  }>;
}

function secureUniform(): number {
  const raw = crypto.randomInt(1, 10_000_000 - 1);
  return raw / 10_000_000 - 0.5;
}

function laplaceNoise(scale: number): number {
  if (scale <= 0) return 0;
  const u = secureUniform();
  const sign = u >= 0 ? 1 : -1;
  return -scale * sign * Math.log(1 - 2 * Math.abs(u));
}

function percentile(sortedVals: number[], pct: number): number {
  if (sortedVals.length === 0) return 0;
  if (sortedVals.length === 1) return sortedVals[0];
  const idx = (pct / 100) * (sortedVals.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedVals[lo];
  const weight = idx - lo;
  return sortedVals[lo] * (1 - weight) + sortedVals[hi] * weight;
}

function median(sortedVals: number[]): number {
  return percentile(sortedVals, 50);
}

function isNumber(val: unknown): val is number {
  return typeof val === "number" && Number.isFinite(val);
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function dpMean(values: number[], epsilon: number): [number, number, number] {
  const sorted = [...values].sort((a, b) => a - b);
  const lo = percentile(sorted, 5);
  const hi = percentile(sorted, 95);
  const clipped = sorted.map((v) => Math.min(Math.max(v, lo), hi));
  const trueMean =
    clipped.reduce((acc, v) => acc + v, 0) / Math.max(1, clipped.length);
  const sensitivity = Math.max(1e-6, (hi - lo) / Math.max(1, clipped.length));
  const scale = sensitivity / Math.max(0.1, epsilon);
  const noisy = Math.min(Math.max(trueMean + laplaceNoise(scale), lo), hi);
  return [round3(noisy), round3(lo), round3(hi)];
}

/**
 * TypeScript serverless fallback for OVRO's Consent-to-Compute worker.
 * Mirrors workers/compute-worker/worker.py (PII stripping, k-anonymity, Winsorization, CSPRNG Laplace DP)
 * for environments without a Python runtime (e.g. Vercel Serverless Functions).
 */
export function runInProcessPrivacyCompute(payload: FallbackWorkerPayload): {
  aggregatedResult: Record<string, unknown>;
  privacyReport: Record<string, unknown>;
  durationMs: number;
} {
  const startedAt = Date.now();
  const analysisType = payload.analysisType || "SUMMARY_STATS";
  const minK = Math.max(1, Math.floor(payload.minKAnonymity || 5));
  const epsilon = Math.max(0.1, Number(payload.epsilon || 1.5));

  const allRows: Record<string, unknown>[] = [];
  const allStripped = new Set<string>();
  const uniqueContributors = new Set<string>();

  for (const ds of payload.datasets || []) {
    const contributor = String(ds.contributorHash || ds.datasetId || "unknown");
    uniqueContributors.add(contributor);
    for (const row of ds.records || []) {
      const cleanRow: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(row)) {
        if (PII_PATTERN.test(k)) {
          allStripped.add(k);
        } else {
          cleanRow[k] = v;
        }
      }
      cleanRow.__contributor__ = contributor;
      allRows.push(cleanRow);
    }
  }

  const contributorCount = uniqueContributors.size;
  const kSatisfied = contributorCount >= minK;

  const privacyReport: Record<string, unknown> = {
    k_anonymity_threshold: minK,
    unique_contributors: contributorCount,
    k_anonymity_satisfied: kSatisfied,
    epsilon_budget_spent: epsilon,
    noise_mechanism: "Laplace (CSPRNG)",
    execution_runtime: "Node.js Isolated Fallback (Serverless)",
    pii_fields_stripped: Array.from(allStripped).sort(),
    suppressed_cohorts_count: 0,
    raw_records_exposed: false,
  };

  if (!kSatisfied) {
    return {
      aggregatedResult: {
        analysis_type: analysisType,
        suppressed: true,
        reason: `Privacy gate suppressed output: ${contributorCount} unique contributors is below required k-anonymity threshold (${minK}).`,
        contributors_count: contributorCount,
        total_records_processed: allRows.length,
      },
      privacyReport,
      durationMs: Date.now() - startedAt,
    };
  }

  // Detect numeric & categorical fields
  const numericCounts = new Map<string, number>();
  const totalCounts = new Map<string, number>();
  for (const row of allRows.slice(0, 300)) {
    for (const [k, v] of Object.entries(row)) {
      if (k === "__contributor__" || v === null || v === undefined || v === "") {
        continue;
      }
      totalCounts.set(k, (totalCounts.get(k) || 0) + 1);
      if (isNumber(v)) {
        numericCounts.set(k, (numericCounts.get(k) || 0) + 1);
      }
    }
  }

  const numericFields: string[] = [];
  const categoricalFields: string[] = [];
  for (const [k, total] of totalCounts.entries()) {
    if (total === 0) continue;
    if ((numericCounts.get(k) || 0) / total >= 0.8) {
      numericFields.push(k);
    } else if (k !== "date") {
      categoricalFields.push(k);
    }
  }
  numericFields.sort();
  categoricalFields.sort();

  if (numericFields.length === 0) {
    return {
      aggregatedResult: {
        analysis_type: analysisType,
        contributors_count: contributorCount,
        total_records_processed: allRows.length,
        message: "No numeric metrics found in authorized datasets.",
      },
      privacyReport,
      durationMs: Date.now() - startedAt,
    };
  }

  const chosenMetric =
    payload.targetMetric && numericFields.includes(payload.targetMetric)
      ? payload.targetMetric
      : numericFields[0];
  const chosenGroup =
    payload.groupByField && categoricalFields.includes(payload.groupByField)
      ? payload.groupByField
      : categoricalFields[0] ?? null;

  if (analysisType === "COHORT_COMPARISON" && chosenGroup) {
    const groups = new Map<
      string,
      { vals: number[]; contributors: Set<string> }
    >();
    for (const row of allRows) {
      const grp = String(row[chosenGroup] ?? "unknown");
      const val = row[chosenMetric];
      if (!isNumber(val)) continue;
      if (!groups.has(grp)) {
        groups.set(grp, { vals: [], contributors: new Set() });
      }
      const bucket = groups.get(grp)!;
      bucket.vals.push(val);
      bucket.contributors.add(String(row.__contributor__));
    }

    const cohorts: Record<string, unknown>[] = [];
    let suppressed = 0;
    const perGroupEps = epsilon / Math.max(1, groups.size);
    for (const [grp, bucket] of Array.from(groups.entries()).sort((a, b) =>
      a[0].localeCompare(b[0])
    )) {
      if (bucket.contributors.size < minK) {
        suppressed += 1;
        continue;
      }
      const [noisyMean, lo, hi] = dpMean(bucket.vals, perGroupEps);
      cohorts.push({
        cohort: grp,
        contributors: bucket.contributors.size,
        records: bucket.vals.length,
        mean: noisyMean,
        p05_clipped: lo,
        p95_clipped: hi,
      });
    }
    privacyReport.suppressed_cohorts_count = suppressed;

    return {
      aggregatedResult: {
        analysis_type: analysisType,
        metric: chosenMetric,
        group_by: chosenGroup,
        contributors_count: contributorCount,
        total_records_processed: allRows.length,
        cohorts,
      },
      privacyReport,
      durationMs: Date.now() - startedAt,
    };
  }

  if (analysisType === "TREND_AGGREGATION") {
    const buckets = new Map<
      string,
      { vals: number[]; contributors: Set<string> }
    >();
    for (const row of allRows) {
      const dateStr = String(row.date ?? row.timestamp ?? "all").slice(0, 7);
      const val = row[chosenMetric];
      if (!isNumber(val)) continue;
      if (!buckets.has(dateStr)) {
        buckets.set(dateStr, { vals: [], contributors: new Set() });
      }
      const b = buckets.get(dateStr)!;
      b.vals.push(val);
      b.contributors.add(String(row.__contributor__));
    }

    const series: Record<string, unknown>[] = [];
    let suppressed = 0;
    const perBucketEps = epsilon / Math.max(1, buckets.size);
    for (const [period, b] of Array.from(buckets.entries()).sort((a, b) =>
      a[0].localeCompare(b[0])
    )) {
      if (b.contributors.size < minK) {
        suppressed += 1;
        continue;
      }
      const [noisyMean] = dpMean(b.vals, perBucketEps);
      series.push({
        period,
        contributors: b.contributors.size,
        records: b.vals.length,
        mean: noisyMean,
      });
    }
    privacyReport.suppressed_cohorts_count = suppressed;

    return {
      aggregatedResult: {
        analysis_type: analysisType,
        metric: chosenMetric,
        contributors_count: contributorCount,
        total_records_processed: allRows.length,
        series,
      },
      privacyReport,
      durationMs: Date.now() - startedAt,
    };
  }

  if (analysisType === "CORRELATION_MATRIX") {
    const fields = numericFields.slice(0, 6);
    const matrix: Record<string, Record<string, number>> = {};
    for (const f1 of fields) {
      matrix[f1] = {};
      for (const f2 of fields) {
        if (f1 === f2) {
          matrix[f1][f2] = 1;
          continue;
        }
        const pairs: Array<[number, number]> = [];
        for (const row of allRows) {
          if (isNumber(row[f1]) && isNumber(row[f2])) {
            pairs.push([row[f1] as number, row[f2] as number]);
          }
        }
        if (pairs.length < 3) {
          matrix[f1][f2] = 0;
          continue;
        }
        const meanX = pairs.reduce((s, p) => s + p[0], 0) / pairs.length;
        const meanY = pairs.reduce((s, p) => s + p[1], 0) / pairs.length;
        let num = 0;
        let dx = 0;
        let dy = 0;
        for (const [x, y] of pairs) {
          num += (x - meanX) * (y - meanY);
          dx += (x - meanX) ** 2;
          dy += (y - meanY) ** 2;
        }
        const corr = dx > 0 && dy > 0 ? num / Math.sqrt(dx * dy) : 0;
        const noisyCorr = Math.min(
          1,
          Math.max(-1, corr + laplaceNoise(0.05 / epsilon))
        );
        matrix[f1][f2] = round3(noisyCorr);
      }
    }

    return {
      aggregatedResult: {
        analysis_type: analysisType,
        contributors_count: contributorCount,
        total_records_processed: allRows.length,
        fields,
        correlation_matrix: matrix,
      },
      privacyReport,
      durationMs: Date.now() - startedAt,
    };
  }

  // Default: SUMMARY_STATS
  const perMetricEps = epsilon / Math.max(1, numericFields.length);
  const metricsOut: Record<string, unknown> = {};
  for (const field of numericFields) {
    const vals = allRows
      .map((r) => r[field])
      .filter((v): v is number => isNumber(v));
    if (vals.length === 0) continue;
    const sorted = [...vals].sort((a, b) => a - b);
    const [noisyMean, lo, hi] = dpMean(vals, perMetricEps);
    metricsOut[field] = {
      mean: noisyMean,
      median: round3(median(sorted)),
      p25: round3(percentile(sorted, 25)),
      p75: round3(percentile(sorted, 75)),
      p05_clipped: lo,
      p95_clipped: hi,
      sample_count: vals.length,
    };
  }

  return {
    aggregatedResult: {
      analysis_type: "SUMMARY_STATS",
      contributors_count: contributorCount,
      total_records_processed: allRows.length,
      metrics: metricsOut,
    },
    privacyReport,
    durationMs: Date.now() - startedAt,
  };
}
