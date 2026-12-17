import { spawn } from "child_process";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { v4 as uuidv4 } from "uuid";
import { inArray } from "drizzle-orm";
import type { AnalysisType, UsagePurpose } from "@ovro/shared";
import { config } from "../config/env";
import { getDb } from "../db";
import { computeJobs, datasets, licenses } from "../db/schema";
import { decryptStoredDataset } from "./crypto";
import { runInProcessPrivacyCompute } from "./computeFallback";
import {
  ContributorMetricInput,
  executeAndPersistRevenueDistribution,
} from "./revenue";

export interface LicenseValidationOutcome {
  authorized: Array<{
    license: typeof licenses.$inferSelect;
    dataset: typeof datasets.$inferSelect;
  }>;
  rejected: Array<{ licenseId: string; reason: string }>;
}

/**
 * Strict Consent-to-Compute gatekeeper.
 * Verifies ownership, ACTIVE status, non-revocation, non-expiration, and exact purpose binding.
 */
export function evaluateLicenseEligibility(
  requestedIds: string[],
  foundLicenses: Array<typeof licenses.$inferSelect>,
  datasetMap: Map<string, typeof datasets.$inferSelect>,
  organizationId: string,
  requestedPurpose: UsagePurpose,
  now: Date = new Date()
): LicenseValidationOutcome {
  const licenseMap = new Map(foundLicenses.map((l) => [l.id, l]));
  const authorized: LicenseValidationOutcome["authorized"] = [];
  const rejected: LicenseValidationOutcome["rejected"] = [];

  for (const licenseId of requestedIds) {
    const lic = licenseMap.get(licenseId);
    if (!lic) {
      rejected.push({ licenseId, reason: "License not found" });
      continue;
    }
    if (lic.organizationId !== organizationId) {
      rejected.push({
        licenseId,
        reason: "Unauthorized: license belongs to another organization",
      });
      continue;
    }
    if (lic.status === "REVOKED" || lic.revokedAt) {
      rejected.push({
        licenseId,
        reason: "Access blocked: contributor revoked future consent",
      });
      continue;
    }
    if (lic.status !== "ACTIVE") {
      rejected.push({
        licenseId,
        reason: `License is not active (current status: ${lic.status})`,
      });
      continue;
    }
    if (new Date(lic.expiresAt).getTime() <= now.getTime()) {
      rejected.push({
        licenseId,
        reason: "Access blocked: license has expired",
      });
      continue;
    }
    if (lic.usagePurpose !== requestedPurpose) {
      rejected.push({
        licenseId,
        reason: `Purpose mismatch: licensed for ${lic.usagePurpose}, requested ${requestedPurpose}`,
      });
      continue;
    }

    const dataset = datasetMap.get(lic.datasetId);
    if (!dataset) {
      rejected.push({ licenseId, reason: "Referenced vault dataset missing" });
      continue;
    }
    if (dataset.status !== "ACTIVE") {
      rejected.push({
        licenseId,
        reason: `Vault dataset is currently ${dataset.status}`,
      });
      continue;
    }
    if (!dataset.permissions.allowedPurposes.includes(requestedPurpose)) {
      rejected.push({
        licenseId,
        reason: "Dataset vault permissions do not allow this usage purpose",
      });
      continue;
    }

    authorized.push({ license: lic, dataset });
  }

  return { authorized, rejected };
}

interface WorkerPayload {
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

export async function runIsolatedPythonWorker(
  payload: WorkerPayload
): Promise<{
  aggregatedResult: Record<string, unknown>;
  privacyReport: Record<string, unknown>;
  durationMs: number;
}> {
  if (process.env.VERCEL || !fs.existsSync(config.computeWorkerPath)) {
    return runInProcessPrivacyCompute(payload);
  }

  const startedAt = Date.now();
  const ephemeralDir = fs.mkdtempSync(path.join(os.tmpdir(), "ovro-compute-"));
  const inputFile = path.join(ephemeralDir, "job_input.json");

  try {
    fs.writeFileSync(inputFile, JSON.stringify(payload), { mode: 0o600 });

    const stdout = await new Promise<string>((resolve, reject) => {
      const child = spawn(
        config.pythonBin,
        [config.computeWorkerPath, "--input", inputFile],
        {
          cwd: ephemeralDir,
          stdio: ["ignore", "pipe", "pipe"],
          env: {
            PYTHONNOUSERSITE: "1",
            PYTHONDONTWRITEBYTECODE: "1",
            OVRO_ISOLATED_JOB: payload.jobId,
            PATH: process.env.PATH || "",
            SYSTEMROOT: process.env.SYSTEMROOT || "",
          },
        }
      );

      let out = "";
      let err = "";
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(
          new Error(
            `Isolated compute job exceeded timeout of ${config.computeTimeoutMs}ms`
          )
        );
      }, config.computeTimeoutMs);

      child.stdout.on("data", (chunk) => {
        out += chunk.toString("utf8");
      });
      child.stderr.on("data", (chunk) => {
        err += chunk.toString("utf8");
      });
      child.on("error", (spawnErr) => {
        clearTimeout(timer);
        reject(spawnErr);
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (code !== 0) {
          reject(
            new Error(
              `Python compute worker exited with code ${code}: ${err || out}`
            )
          );
          return;
        }
        resolve(out);
      });
    });

    const parsed = JSON.parse(stdout) as {
      aggregated_result: Record<string, unknown>;
      privacy_report: Record<string, unknown>;
    };

    return {
      aggregatedResult: parsed.aggregated_result,
      privacyReport: parsed.privacy_report,
      durationMs: Date.now() - startedAt,
    };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") {
      return runInProcessPrivacyCompute(payload);
    }
    throw err;
  } finally {
    // Ephemeral workspace scrubbing — raw decrypted datasets never persist after compute
    try {
      fs.rmSync(ephemeralDir, { recursive: true, force: true });
    } catch {
      // Best-effort cleanup
    }
  }
}

export async function executeComputeJob(params: {
  organizationId: string;
  requestId?: string | null;
  licenseIds: string[];
  title: string;
  analysisType: AnalysisType;
  usagePurpose: UsagePurpose;
  targetMetric?: string;
  groupByField?: string;
  minKAnonymity: number;
  epsilon: number;
  grossBudgetUsd?: number;
}) {
  const db = getDb();
  const jobId = uuidv4();

  const foundLicenses = await db
    .select()
    .from(licenses)
    .where(inArray(licenses.id, params.licenseIds));

  const datasetIds = Array.from(new Set(foundLicenses.map((l) => l.datasetId)));
  const foundDatasets =
    datasetIds.length > 0
      ? await db.select().from(datasets).where(inArray(datasets.id, datasetIds))
      : [];
  const datasetMap = new Map(foundDatasets.map((d) => [d.id, d]));

  const validation = evaluateLicenseEligibility(
    params.licenseIds,
    foundLicenses,
    datasetMap,
    params.organizationId,
    params.usagePurpose
  );

  if (validation.authorized.length === 0) {
    const [rejectedJob] = await db
      .insert(computeJobs)
      .values({
        id: jobId,
        organizationId: params.organizationId,
        requestId: params.requestId ?? null,
        title: params.title,
        analysisType: params.analysisType,
        usagePurpose: params.usagePurpose,
        privacyConfig: {
          minKAnonymity: params.minKAnonymity,
          epsilon: params.epsilon,
          targetMetric: params.targetMetric,
          groupByField: params.groupByField,
        },
        status: "REJECTED",
        authorizedLicenseIds: [],
        rejectedLicenses: validation.rejected,
        aggregatedResult: null,
        privacyReport: null,
        errorMessage:
          "No licenses passed purpose, active status, expiration, and revocation verification.",
        completedAt: new Date(),
      })
      .returning();

    return { job: rejectedJob, distribution: null };
  }

  await db.insert(computeJobs).values({
    id: jobId,
    organizationId: params.organizationId,
    requestId: params.requestId ?? null,
    title: params.title,
    analysisType: params.analysisType,
    usagePurpose: params.usagePurpose,
    privacyConfig: {
      minKAnonymity: params.minKAnonymity,
      epsilon: params.epsilon,
      targetMetric: params.targetMetric,
      groupByField: params.groupByField,
    },
    status: "RUNNING",
    authorizedLicenseIds: validation.authorized.map((a) => a.license.id),
    rejectedLicenses: validation.rejected,
    aggregatedResult: null,
    privacyReport: null,
  });

  try {
    // Decrypt only authorized datasets inside server memory for isolated subprocess execution
    const decryptedPayloads = validation.authorized.map(({ license, dataset }) => {
      const records = decryptStoredDataset(
        dataset.id,
        dataset.storageObjectKey,
        dataset.encryptionIv,
        dataset.encryptionAuthTag,
        undefined,
        dataset.encryptedCiphertext
      );
      return {
        datasetId: dataset.id,
        contributorHash: license.licenseHash.slice(0, 16),
        category: dataset.category,
        records,
      };
    });

    const workerResult = await runIsolatedPythonWorker({
      jobId,
      analysisType: params.analysisType,
      targetMetric: params.targetMetric,
      groupByField: params.groupByField,
      minKAnonymity: params.minKAnonymity,
      epsilon: params.epsilon,
      datasets: decryptedPayloads,
    });

    const jobHash = crypto
      .createHash("sha256")
      .update(`ovro:job:${jobId}:${params.usagePurpose}:${params.analysisType}`)
      .digest("hex");
    const resultSha256 = crypto
      .createHash("sha256")
      .update(JSON.stringify(workerResult.aggregatedResult))
      .digest("hex");
    const privacyParamsHash = crypto
      .createHash("sha256")
      .update(
        JSON.stringify({
          minKAnonymity: params.minKAnonymity,
          epsilon: params.epsilon,
          report: workerResult.privacyReport,
        })
      )
      .digest("hex");

    const [completedJob] = await db
      .update(computeJobs)
      .set({
        status: "COMPLETED",
        aggregatedResult: workerResult.aggregatedResult,
        privacyReport: workerResult.privacyReport,
        jobHash,
        resultSha256,
        privacyParamsHash,
        chainStatus: "NOT_ANCHORED",
        workerDurationMs: workerResult.durationMs,
        completedAt: new Date(),
      })
      .where(inArray(computeJobs.id, [jobId]))
      .returning();

    // Calculate & record Fair Revenue distribution
    const computedGross =
      params.grossBudgetUsd ??
      validation.authorized.reduce(
        (sum, item) => sum + item.license.paymentAmountUsd,
        0
      );

    let distribution = null;
    if (computedGross > 0) {
      const contributors: ContributorMetricInput[] = validation.authorized.map(
        ({ license, dataset }) => ({
          recipientId: license.ownerId,
          licenseId: license.id,
          datasetId: dataset.id,
          qualityScore: dataset.qualityScore,
          recordCount: dataset.recordCount,
          freshnessScore: dataset.freshnessScore,
          relevanceScore:
            license.usagePurpose === params.usagePurpose ? 95 : 70,
        })
      );

      distribution = await executeAndPersistRevenueDistribution({
        computeJobId: jobId,
        requestId: params.requestId ?? null,
        organizationId: params.organizationId,
        grossAmountUsd: computedGross,
        contributors,
      });
    }

    return { job: completedJob, distribution };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Compute execution failed";
    const [failedJob] = await db
      .update(computeJobs)
      .set({
        status: "FAILED",
        errorMessage: message,
        completedAt: new Date(),
      })
      .where(inArray(computeJobs.id, [jobId]))
      .returning();

    return { job: failedJob, distribution: null };
  }
}
