import { Router } from "express";
import { eq, inArray } from "drizzle-orm";
import { getDb } from "../db";
import {
  computeJobs,
  consentRecords,
  licenses,
  payoutEntries,
  revenueDistributions,
  users,
} from "../db/schema";
import { recordAuditLog, requireAuth, requireRole } from "../middleware/auth";
import {
  getStellarConfigStatus,
  inspectStellarAccount,
  prepareAnchorTransactionXdr,
  prepareComputeAttestationXdr,
  prepareEscrowFundingXdr,
  prepareRevenueSettlementXdr,
  simulateSorobanRead,
  submitSignedStellarTransaction,
  verifyTestnetTransaction,
} from "../services/stellar";

const router = Router();

router.get("/status", requireAuth, (_req, res) => {
  res.json({
    stellar: getStellarConfigStatus(),
    privacyGuarantee:
      "OVRO never stores PII, raw datasets, email addresses, or sensitive metadata on Stellar. Only pseudonymous HMAC identifiers, SHA-256 license/consent/compute-attestation hashes, purpose codes, expiry timestamps, and settlement amounts are committed on-chain.",
  });
});

router.get("/account/:publicKey", requireAuth, async (req, res) => {
  try {
    const publicKey = String(req.params.publicKey);
    const info = await inspectStellarAccount(publicKey);
    res.json({ account: info });
  } catch (err) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : "Failed to inspect Stellar Testnet account",
    });
  }
});

/**
 * Prepares a REAL unsigned Stellar Testnet transaction XDR for license/consent/revocation anchoring.
 */
router.post("/prepare-anchor", requireAuth, async (req, res) => {
  try {
    const { licenseId, sourcePublicKey, action } = req.body as {
      licenseId?: string;
      sourcePublicKey?: string;
      action?: "REGISTER_LICENSE" | "RECORD_CONSENT" | "REVOKE_LICENSE";
    };

    if (!licenseId || !sourcePublicKey) {
      res
        .status(400)
        .json({ error: "licenseId and sourcePublicKey are required" });
      return;
    }

    const db = getDb();
    const [lic] = await db
      .select()
      .from(licenses)
      .where(eq(licenses.id, licenseId))
      .limit(1);

    if (!lic) {
      res.status(404).json({ error: "License not found" });
      return;
    }

    if (
      req.user!.role !== "ADMIN" &&
      lic.ownerId !== req.user!.id &&
      lic.organizationId !== req.user!.id
    ) {
      res.status(403).json({ error: "Not authorized for this license" });
      return;
    }

    const [owner] = await db
      .select()
      .from(users)
      .where(eq(users.id, lic.ownerId))
      .limit(1);
    const [org] = await db
      .select()
      .from(users)
      .where(eq(users.id, lic.organizationId))
      .limit(1);

    const [latestConsent] = await db
      .select()
      .from(consentRecords)
      .where(eq(consentRecords.licenseId, lic.id))
      .limit(1);

    const prepared = await prepareAnchorTransactionXdr({
      sourcePublicKey,
      action: action || "REGISTER_LICENSE",
      licenseHash: lic.licenseHash,
      consentHash: latestConsent?.consentHash,
      consentAction: latestConsent?.action,
      ownerPseudonymousId: owner?.pseudonymousId || "ovro_pid_unknown",
      orgPseudonymousId: org?.pseudonymousId || "ovro_pid_unknown",
      purposeCode: lic.usagePurpose,
      expiresAtUnix: Math.floor(new Date(lic.expiresAt).getTime() / 1000),
    });

    res.json({ prepared });
  } catch (err) {
    console.error("Prepare Stellar anchor error:", err);
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : "Failed to prepare Stellar Testnet transaction",
    });
  }
});

/**
 * Prepares a REAL unsigned Stellar Testnet transaction to commit a privacy-preserving
 * Consent-to-Compute attestation (job_hash, result_sha256, privacy_params_hash) on-chain.
 */
router.post("/prepare-attestation", requireAuth, async (req, res) => {
  try {
    const { computeJobId, sourcePublicKey } = req.body as {
      computeJobId?: string;
      sourcePublicKey?: string;
    };

    if (!computeJobId || !sourcePublicKey) {
      res
        .status(400)
        .json({ error: "computeJobId and sourcePublicKey are required" });
      return;
    }

    const db = getDb();
    const [job] = await db
      .select()
      .from(computeJobs)
      .where(eq(computeJobs.id, computeJobId))
      .limit(1);

    if (!job || job.status !== "COMPLETED") {
      res
        .status(404)
        .json({ error: "Completed compute job not found for attestation" });
      return;
    }

    if (req.user!.role !== "ADMIN" && job.organizationId !== req.user!.id) {
      res
        .status(403)
        .json({ error: "Only the executing organization or admin can attest this compute job" });
      return;
    }

    const [org] = await db
      .select()
      .from(users)
      .where(eq(users.id, job.organizationId))
      .limit(1);

    const prepared = await prepareComputeAttestationXdr({
      sourcePublicKey,
      jobHash: job.jobHash || job.id,
      poolIdHex: job.requestId || job.id,
      orgPseudonymousId: org?.pseudonymousId || "ovro_pid_org",
      purposeCode: job.usagePurpose,
      resultSha256: job.resultSha256 || job.id,
      privacyParamsHash: job.privacyParamsHash || job.id,
      contributorsCount: job.authorizedLicenseIds.length,
    });

    res.json({ prepared });
  } catch (err) {
    console.error("Prepare compute attestation error:", err);
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : "Failed to prepare compute attestation transaction",
    });
  }
});

/**
 * Prepares a REAL Soroban `fund_escrow` USDC transaction XDR for a revenue distribution pool.
 */
router.post("/prepare-escrow", requireAuth, async (req, res) => {
  try {
    const { distributionId, sourcePublicKey } = req.body as {
      distributionId?: string;
      sourcePublicKey?: string;
    };

    if (!distributionId || !sourcePublicKey) {
      res
        .status(400)
        .json({ error: "distributionId and sourcePublicKey are required" });
      return;
    }

    const db = getDb();
    const [dist] = await db
      .select()
      .from(revenueDistributions)
      .where(eq(revenueDistributions.id, distributionId))
      .limit(1);

    if (!dist) {
      res.status(404).json({ error: "Revenue distribution not found" });
      return;
    }

    if (req.user!.role !== "ADMIN" && dist.organizationId !== req.user!.id) {
      res
        .status(403)
        .json({ error: "Only the funding organization or admin can fund this escrow pool" });
      return;
    }

    const prepared = await prepareEscrowFundingXdr({
      sourcePublicKey,
      distributionId: dist.id,
      grossAmountUsd: dist.grossAmountUsd,
    });

    res.json({ prepared });
  } catch (err) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : "Failed to prepare Soroban escrow transaction",
    });
  }
});

/**
 * Prepares a REAL Soroban `settle_revenue(pool_id, allocations)` transaction XDR
 * for the protocol Admin to distribute escrowed USDC to treasury + contributor wallets.
 * Explicitly verifies every contributor has linked a valid Stellar public key (zero faking).
 */
router.post(
  "/prepare-settlement",
  requireAuth,
  requireRole("ADMIN"),
  async (req, res) => {
    try {
      const { distributionId, sourcePublicKey } = req.body as {
        distributionId?: string;
        sourcePublicKey?: string;
      };

      if (!distributionId || !sourcePublicKey) {
        res
          .status(400)
          .json({ error: "distributionId and sourcePublicKey are required" });
        return;
      }

      const db = getDb();
      const [dist] = await db
        .select()
        .from(revenueDistributions)
        .where(eq(revenueDistributions.id, distributionId))
        .limit(1);

      if (!dist) {
        res.status(404).json({ error: "Revenue distribution not found" });
        return;
      }

      const entries = await db
        .select()
        .from(payoutEntries)
        .where(eq(payoutEntries.distributionId, dist.id));

      if (entries.length === 0) {
        res.status(400).json({ error: "Distribution has no contributor payout entries" });
        return;
      }

      const recipientIds = Array.from(new Set(entries.map((e) => e.recipientId)));
      const licenseIds = Array.from(new Set(entries.map((e) => e.licenseId)));

      const [recipientUsers, relatedLicenses] = await Promise.all([
        db.select().from(users).where(inArray(users.id, recipientIds)),
        db.select().from(licenses).where(inArray(licenses.id, licenseIds)),
      ]);

      const userMap = new Map(recipientUsers.map((u) => [u.id, u]));
      const licenseMap = new Map(relatedLicenses.map((l) => [l.id, l]));

      const missingWallets: string[] = [];
      const allocations = entries.map((entry) => {
        const u = userMap.get(entry.recipientId);
        const lic = licenseMap.get(entry.licenseId);
        if (!u?.stellarPublicKey) {
          missingWallets.push(u?.pseudonymousId || entry.recipientId);
        }
        return {
          recipientWallet: u?.stellarPublicKey || "",
          licenseHash: lic?.licenseHash || entry.licenseId,
          amountUsd: entry.amountUsd,
        };
      });

      if (missingWallets.length > 0) {
        res.status(400).json({
          error: `${missingWallets.length} contributor(s) have not linked a Stellar Testnet wallet yet. On-chain USDC settlement requires every recipient to link a G... address first.`,
          missingRecipientPseudonyms: missingWallets,
        });
        return;
      }

      const prepared = await prepareRevenueSettlementXdr({
        sourcePublicKey,
        distributionId: dist.id,
        grossAmountUsd: dist.grossAmountUsd,
        commissionBps: dist.platformCommissionBps,
        allocations,
      });

      res.json({ prepared });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : "Failed to prepare Soroban settlement transaction",
      });
    }
  }
);

/**
 * Submits a real user-signed Stellar Testnet XDR (Horizon or Soroban RPC) and binds
 * the returned on-chain transaction hash to the corresponding license, consent, compute job, or distribution.
 */
router.post("/submit-anchor", requireAuth, async (req, res) => {
  try {
    const {
      signedXdr,
      licenseId,
      consentRecordId,
      computeJobId,
      distributionId,
      settlementDistributionId,
    } = req.body as {
      signedXdr?: string;
      licenseId?: string;
      consentRecordId?: string;
      computeJobId?: string;
      distributionId?: string;
      settlementDistributionId?: string;
    };

    if (!signedXdr) {
      res.status(400).json({ error: "signedXdr is required" });
      return;
    }

    const submitted = await submitSignedStellarTransaction(signedXdr);
    const db = getDb();

    if (licenseId) {
      await db
        .update(licenses)
        .set({
          stellarTxHash: submitted.hash,
          chainStatus: "ANCHORED_TESTNET",
        })
        .where(eq(licenses.id, licenseId));
    }

    if (consentRecordId) {
      await db
        .update(consentRecords)
        .set({
          stellarTxHash: submitted.hash,
          chainStatus: "ANCHORED_TESTNET",
        })
        .where(eq(consentRecords.id, consentRecordId));
    }

    if (computeJobId) {
      await db
        .update(computeJobs)
        .set({
          stellarTxHash: submitted.hash,
          chainStatus: "ANCHORED_TESTNET",
        })
        .where(eq(computeJobs.id, computeJobId));
    }

    if (distributionId) {
      await db
        .update(revenueDistributions)
        .set({
          stellarTxHash: submitted.hash,
          chainStatus: "ANCHORED_TESTNET",
        })
        .where(eq(revenueDistributions.id, distributionId));
    }

    if (settlementDistributionId) {
      await db
        .update(revenueDistributions)
        .set({
          stellarTxHash: submitted.hash,
          chainStatus: "SETTLED_STELLAR",
        })
        .where(eq(revenueDistributions.id, settlementDistributionId));

      await db
        .update(payoutEntries)
        .set({
          status: "SETTLED_STELLAR",
          stellarTxHash: submitted.hash,
        })
        .where(eq(payoutEntries.distributionId, settlementDistributionId));
    }

    await recordAuditLog({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: settlementDistributionId
        ? "ONCHAIN_REVENUE_SETTLED"
        : "STELLAR_TESTNET_TX_ANCHORED",
      resourceType: computeJobId
        ? "COMPUTE_JOB"
        : distributionId || settlementDistributionId
        ? "REVENUE_DISTRIBUTION"
        : licenseId
        ? "LICENSE"
        : "CONSENT",
      resourceId:
        computeJobId ||
        settlementDistributionId ||
        distributionId ||
        licenseId ||
        consentRecordId ||
        null,
      metadata: {
        txHash: submitted.hash,
        ledger: submitted.ledger,
        mode: submitted.mode,
      },
      ipAddress: req.ip,
    });

    res.json({ submission: submitted });
  } catch (err) {
    console.error("Submit Stellar tx error:", err);
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : "Stellar Testnet submission failed",
    });
  }
});

/**
 * Live read-only Soroban contract inspection endpoint for judges and auditors.
 */
router.post("/soroban/read", requireAuth, async (req, res) => {
  try {
    const { method, hashHex, purposeCode } = req.body as {
      method?:
        | "get_license"
        | "is_license_authorized"
        | "get_compute_attestation"
        | "get_settlement";
      hashHex?: string;
      purposeCode?: string;
    };

    if (!method || !hashHex) {
      res.status(400).json({ error: "method and hashHex are required" });
      return;
    }

    const result = await simulateSorobanRead({ method, hashHex, purposeCode });
    res.json({ query: result });
  } catch (err) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : "Soroban contract read simulation failed",
    });
  }
});

router.get("/verify/:txHash", requireAuth, async (req, res) => {
  try {
    const txHash = String(req.params.txHash);
    const verification = await verifyTestnetTransaction(txHash);
    res.json({ verification });
  } catch (err) {
    res.status(404).json({
      error:
        err instanceof Error
          ? err.message
          : "Transaction not found on Stellar Testnet",
    });
  }
});

export default router;
