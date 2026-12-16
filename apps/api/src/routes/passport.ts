import { Router } from "express";
import { desc, eq } from "drizzle-orm";
import { getDb } from "../db";
import {
  computeJobs,
  consentRecords,
  datasets,
  licenses,
  payoutEntries,
  revenueDistributions,
  users,
} from "../db/schema";
import { requireAuth, requireRole } from "../middleware/auth";

const router = Router();

/**
 * Data Usage Passport — transparent, exportable provenance log for every data owner.
 * Shows who requested their data, explicit purpose, authorizing license, access window,
 * compute analyses performed, revenue received, and Stellar anchoring status.
 */
router.get("/", requireAuth, requireRole("INDIVIDUAL", "ADMIN"), async (req, res) => {
  try {
    const db = getDb();
    const targetOwnerId =
      req.user!.role === "ADMIN" && typeof req.query.userId === "string"
        ? req.query.userId
        : req.user!.id;

    const [
      ownerLicenses,
      ownerDatasets,
      ownerConsents,
      ownerPayouts,
      allJobs,
      allDistributions,
      allUsers,
    ] = await Promise.all([
      db
        .select()
        .from(licenses)
        .where(eq(licenses.ownerId, targetOwnerId))
        .orderBy(desc(licenses.createdAt)),
      db.select().from(datasets).where(eq(datasets.ownerId, targetOwnerId)),
      db
        .select()
        .from(consentRecords)
        .where(eq(consentRecords.ownerId, targetOwnerId))
        .orderBy(desc(consentRecords.createdAt)),
      db
        .select()
        .from(payoutEntries)
        .where(eq(payoutEntries.recipientId, targetOwnerId))
        .orderBy(desc(payoutEntries.createdAt)),
      db.select().from(computeJobs).orderBy(desc(computeJobs.createdAt)),
      db.select().from(revenueDistributions),
      db.select().from(users),
    ]);

    const datasetMap = new Map(ownerDatasets.map((d) => [d.id, d]));
    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    const distMap = new Map(allDistributions.map((d) => [d.id, d]));
    const owner = userMap.get(targetOwnerId);

    const passportEntries = ownerLicenses.map((lic) => {
      const org = userMap.get(lic.organizationId);
      const ds = datasetMap.get(lic.datasetId);
      const relatedJobs = allJobs
        .filter((j) => (j.authorizedLicenseIds || []).includes(lic.id))
        .map((j) => ({
          jobId: j.id,
          title: j.title,
          analysisType: j.analysisType,
          usagePurpose: j.usagePurpose,
          status: j.status,
          executedAt: j.completedAt || j.createdAt,
          privacyConfig: j.privacyConfig,
        }));

      const relatedPayouts = ownerPayouts
        .filter((p) => p.licenseId === lic.id)
        .map((p) => {
          const dist = distMap.get(p.distributionId);
          return {
            payoutId: p.id,
            amountUsd: p.amountUsd,
            sharePct: p.sharePct,
            status: p.status,
            settlementAsset: dist?.settlementAsset || "USDC",
            stellarTxHash: p.stellarTxHash || dist?.stellarTxHash || null,
            createdAt: p.createdAt,
          };
        });

      const relatedConsents = ownerConsents.filter((c) => c.licenseId === lic.id);
      const totalReceivedUsd = Number(
        relatedPayouts.reduce((sum, p) => sum + p.amountUsd, 0).toFixed(2)
      );

      return {
        licenseId: lic.id,
        licenseHash: lic.licenseHash,
        status: lic.status,
        organization: {
          id: lic.organizationId,
          name: org?.organizationName || org?.displayName || "Organization",
          domain: org?.organizationDomain || null,
          kybVerified: org?.kybVerified || false,
        },
        dataset: {
          id: lic.datasetId,
          title: ds?.title || "Encrypted Dataset",
          category: lic.category,
          recordCount: ds?.recordCount || 0,
        },
        usagePurpose: lic.usagePurpose,
        accessWindow: {
          startsAt: lic.startsAt,
          expiresAt: lic.expiresAt,
          revokedAt: lic.revokedAt,
          revocationReason: lic.revocationReason,
        },
        offeredPaymentUsd: lic.paymentAmountUsd,
        totalReceivedUsd,
        analysesPerformed: relatedJobs,
        payouts: relatedPayouts,
        consentEvents: relatedConsents,
        blockchain: {
          chainStatus: lic.chainStatus,
          stellarTxHash: lic.stellarTxHash,
          sorobanLicenseId: lic.sorobanLicenseId,
          explorerUrl: lic.stellarTxHash
            ? `https://stellar.expert/explorer/testnet/tx/${lic.stellarTxHash}`
            : null,
        },
        createdAt: lic.createdAt,
      };
    });

    const summary = {
      passportHolderPseudonymousId: owner?.pseudonymousId || null,
      totalLicensesIssued: ownerLicenses.length,
      activeLicenses: ownerLicenses.filter((l) => l.status === "ACTIVE").length,
      revokedLicenses: ownerLicenses.filter((l) => l.status === "REVOKED").length,
      uniqueOrganizationsAuthorized: new Set(
        ownerLicenses
          .filter((l) => l.status === "ACTIVE" || l.status === "EXPIRED")
          .map((l) => l.organizationId)
      ).size,
      totalAnalysesExecuted: passportEntries.reduce(
        (sum, e) => sum + e.analysesPerformed.length,
        0
      ),
      totalEarningsUsd: Number(
        ownerPayouts.reduce((sum, p) => sum + p.amountUsd, 0).toFixed(2)
      ),
      generatedAt: new Date().toISOString(),
      complianceNotice:
        "This Data Usage Passport supports GDPR (Art. 15/30) and KVKK transparency obligations. User consent alone does not constitute full legal compliance; data controllers remain responsible for lawful basis, DPIA, and statutory duties.",
    };

    if (req.query.format === "csv") {
      const headers = [
        "license_id",
        "organization",
        "dataset",
        "category",
        "usage_purpose",
        "status",
        "starts_at",
        "expires_at",
        "revoked_at",
        "analyses_count",
        "total_received_usd",
        "stellar_tx_hash",
      ];
      const csvRows = [
        headers.join(","),
        ...passportEntries.map((e) =>
          [
            e.licenseId,
            JSON.stringify(e.organization.name),
            JSON.stringify(e.dataset.title),
            e.dataset.category,
            e.usagePurpose,
            e.status,
            e.accessWindow.startsAt ? new Date(e.accessWindow.startsAt).toISOString() : "",
            new Date(e.accessWindow.expiresAt).toISOString(),
            e.accessWindow.revokedAt ? new Date(e.accessWindow.revokedAt).toISOString() : "",
            e.analysesPerformed.length,
            e.totalReceivedUsd,
            e.blockchain.stellarTxHash || "",
          ].join(",")
        ),
      ];
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="ovro-data-usage-passport.csv"'
      );
      res.send(csvRows.join("\n"));
      return;
    }

    res.json({ summary, entries: passportEntries });
  } catch (err) {
    console.error("Passport fetch error:", err);
    res.status(500).json({ error: "Failed to build Data Usage Passport" });
  }
});

export default router;
