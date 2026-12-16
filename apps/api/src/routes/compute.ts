import { Router } from "express";
import { desc, eq } from "drizzle-orm";
import { CreateComputeJobSchema } from "@ovro/shared";
import { getDb } from "../db";
import { computeJobs, licenses, users } from "../db/schema";
import { recordAuditLog, requireAuth, requireRole } from "../middleware/auth";
import { executeComputeJob } from "../services/compute";

const router = Router();

router.get("/", requireAuth, async (req, res) => {
  try {
    const db = getDb();
    const user = req.user!;

    const [allJobs, allOrgs] = await Promise.all([
      db.select().from(computeJobs).orderBy(desc(computeJobs.createdAt)),
      db.select().from(users).where(eq(users.role, "ORGANIZATION")),
    ]);
    const orgMap = new Map(
      allOrgs.map((o) => [o.id, o.organizationName || o.displayName])
    );

    let scoped = allJobs;
    if (user.role === "ORGANIZATION") {
      scoped = allJobs.filter((j) => j.organizationId === user.id);
    } else if (user.role === "INDIVIDUAL") {
      const userLicenses = await db
        .select({ id: licenses.id })
        .from(licenses)
        .where(eq(licenses.ownerId, user.id));
      const userLicenseSet = new Set(userLicenses.map((l) => l.id));
      scoped = allJobs.filter((j) =>
        (j.authorizedLicenseIds || []).some((id) => userLicenseSet.has(id))
      );
    }

    res.json({
      jobs: scoped.map((j) => ({
        ...j,
        organizationName: orgMap.get(j.organizationId) || "Organization",
      })),
      architectureGuarantees: {
        implemented: [
          "Server-side purpose binding, active status, expiration, and revocation verification prior to decryption",
          "AES-256-GCM encrypted Personal Data Vault at rest; raw datasets decrypted only inside ephemeral job memory",
          "Isolated Python worker subprocess with stripped environment and automatic ephemeral temp-directory scrubbing",
          "PII field stripping before computation",
          "k-Anonymity cohort threshold enforcement (suppresses cohorts smaller than k contributors)",
          "Laplace differential privacy noise injection with configurable epsilon privacy budget",
          "Zero raw record disclosure — buyers receive strictly aggregated statistics",
        ],
        futureProductionEnhancements: [
          "Hardware Trusted Execution Environments (AWS Nitro Enclaves / Intel SGX) with remote cryptographic attestation",
          "Zero-knowledge proofs of computation integrity over committed Vault Merkle roots",
          "Federated / MPC cross-silo learning for deep model weights without centralized memory decryption",
        ],
      },
    });
  } catch (err) {
    console.error("Compute jobs list error:", err);
    res.status(500).json({ error: "Failed to load compute jobs" });
  }
});

router.post(
  "/jobs",
  requireAuth,
  requireRole("ORGANIZATION", "ADMIN"),
  async (req, res) => {
    try {
      const parsed = CreateComputeJobSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "Invalid compute job request",
          details: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const input = parsed.data;
      const result = await executeComputeJob({
        organizationId: req.user!.id,
        requestId: input.requestId,
        licenseIds: input.licenseIds,
        title: input.title,
        analysisType: input.analysisType,
        usagePurpose: input.usagePurpose,
        targetMetric: input.targetMetric,
        groupByField: input.groupByField,
        minKAnonymity: input.minKAnonymity,
        epsilon: input.epsilon,
        grossBudgetUsd: input.grossBudgetUsd,
      });

      await recordAuditLog({
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action:
          result.job.status === "COMPLETED"
            ? "COMPUTE_JOB_COMPLETED"
            : "COMPUTE_JOB_BLOCKED_OR_FAILED",
        resourceType: "COMPUTE_JOB",
        resourceId: result.job.id,
        metadata: {
          analysisType: input.analysisType,
          usagePurpose: input.usagePurpose,
          status: result.job.status,
          authorizedCount: result.job.authorizedLicenseIds.length,
          rejectedCount: result.job.rejectedLicenses.length,
        },
        ipAddress: req.ip,
      });

      const statusCode = result.job.status === "REJECTED" ? 403 : 201;
      res.status(statusCode).json(result);
    } catch (err) {
      console.error("Execute compute job error:", err);
      res.status(500).json({ error: "Failed to execute Consent-to-Compute job" });
    }
  }
);

export default router;
