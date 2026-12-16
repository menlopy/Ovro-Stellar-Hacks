import { Router } from "express";
import { desc, eq } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import {
  CreateDataRequestSchema,
  DataCategories,
  DataCategoryLabels,
  type DataCategory,
  type UsagePurpose,
} from "@ovro/shared";
import { getDb } from "../db";
import {
  consentRecords,
  dataRequests,
  datasets,
  licenses,
  users,
} from "../db/schema";
import { recordAuditLog, requireAuth, requireRole } from "../middleware/auth";
import { computeConsentHash, computeLicenseHash } from "../services/crypto";

const router = Router();

/**
 * Browse anonymized Data Pools in the OVRO Marketplace.
 * Strictly returns aggregated pool statistics and schema metadata — NEVER raw personal records or user emails.
 */
router.get("/pools", requireAuth, async (req, res) => {
  try {
    const db = getDb();
    const categoryFilter = req.query.category as string | undefined;
    const minQuality = Number(req.query.minQuality || 0);
    const purposeFilter = req.query.purpose as UsagePurpose | undefined;

    const allDatasets = await db
      .select()
      .from(datasets)
      .where(eq(datasets.status, "ACTIVE"));

    const discoverable = allDatasets.filter((ds) => {
      if (!ds.permissions.allowDiscovery) return false;
      if (categoryFilter && categoryFilter !== "ALL" && ds.category !== categoryFilter) {
        return false;
      }
      if (ds.qualityScore < minQuality) return false;
      if (purposeFilter && !ds.permissions.allowedPurposes.includes(purposeFilter)) {
        return false;
      }
      return true;
    });

    const pools = DataCategories.map((cat) => {
      const matching = discoverable.filter((d) => d.category === cat);
      const uniqueContributors = new Set(matching.map((d) => d.ownerId)).size;
      const totalRecords = matching.reduce((s, d) => s + d.recordCount, 0);
      const avgQuality =
        matching.length > 0
          ? Number(
              (
                matching.reduce((s, d) => s + d.qualityScore, 0) / matching.length
              ).toFixed(1)
            )
          : 0;
      const avgFreshness =
        matching.length > 0
          ? Number(
              (
                matching.reduce((s, d) => s + d.freshnessScore, 0) / matching.length
              ).toFixed(1)
            )
          : 0;
      const avgMinPayout =
        matching.length > 0
          ? Number(
              (
                matching.reduce((s, d) => s + d.permissions.minPayoutUsd, 0) /
                matching.length
              ).toFixed(2)
            )
          : 0;

      const availableFields = Array.from(
        new Set(matching.flatMap((m) => m.schemaSummary.numericFields))
      );
      const supportedPurposes = Array.from(
        new Set(matching.flatMap((m) => m.permissions.allowedPurposes))
      );

      return {
        category: cat as DataCategory,
        label: DataCategoryLabels[cat],
        datasetsCount: matching.length,
        contributorsCount: uniqueContributors,
        totalRecords,
        averageQualityScore: avgQuality,
        averageFreshnessScore: avgFreshness,
        suggestedPerContributorUsd: Math.max(12, avgMinPayout),
        availableNumericMetrics: availableFields,
        supportedPurposes,
        // Pseudonymized catalog preview (no owner PII)
        eligibleDatasets: matching.map((m) => ({
          id: m.id,
          title: m.title,
          category: m.category,
          recordCount: m.recordCount,
          qualityScore: m.qualityScore,
          freshnessScore: m.freshnessScore,
          minPayoutUsd: m.permissions.minPayoutUsd,
          maxLicenseDays: m.permissions.maxLicenseDays,
          requireManualApproval: m.permissions.requireManualApproval,
          allowedPurposes: m.permissions.allowedPurposes,
          numericFields: m.schemaSummary.numericFields,
        })),
      };
    }).filter((pool) =>
      categoryFilter && categoryFilter !== "ALL"
        ? pool.category === categoryFilter
        : true
    );

    res.json({ pools });
  } catch (err) {
    console.error("Marketplace pools error:", err);
    res.status(500).json({ error: "Failed to load data marketplace pools" });
  }
});

router.get("/requests", requireAuth, async (req, res) => {
  try {
    const db = getDb();
    const [allRequests, orgs, allLicenses] = await Promise.all([
      db.select().from(dataRequests).orderBy(desc(dataRequests.createdAt)),
      db.select().from(users).where(eq(users.role, "ORGANIZATION")),
      db.select().from(licenses),
    ]);

    const orgMap = new Map(
      orgs.map((o) => [
        o.id,
        {
          name: o.organizationName || o.displayName,
          domain: o.organizationDomain,
          kybVerified: o.kybVerified,
        },
      ])
    );

    const scoped =
      req.user!.role === "ORGANIZATION"
        ? allRequests.filter((r) => r.organizationId === req.user!.id)
        : allRequests;

    const enriched = scoped.map((r) => {
      const reqLicenses = allLicenses.filter((l) => l.requestId === r.id);
      const orgInfo = orgMap.get(r.organizationId);
      return {
        ...r,
        organizationName: orgInfo?.name || "Organization",
        organizationDomain: orgInfo?.domain || null,
        organizationVerified: orgInfo?.kybVerified || false,
        licensesSummary: {
          total: reqLicenses.length,
          active: reqLicenses.filter((l) => l.status === "ACTIVE").length,
          pending: reqLicenses.filter((l) => l.status === "PENDING").length,
          rejected: reqLicenses.filter((l) => l.status === "REJECTED").length,
          revoked: reqLicenses.filter((l) => l.status === "REVOKED").length,
        },
      };
    });

    res.json({ requests: enriched });
  } catch (err) {
    console.error("Marketplace requests error:", err);
    res.status(500).json({ error: "Failed to fetch data access requests" });
  }
});

/**
 * Organization submits a data access request to the marketplace.
 * Automatically dispatches PENDING license offers to matching contributors (or auto-approves only if contributor explicitly disabled manual approval and all terms match).
 */
router.post(
  "/requests",
  requireAuth,
  requireRole("ORGANIZATION", "ADMIN"),
  async (req, res) => {
    try {
      const parsed = CreateDataRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "Invalid data access request",
          details: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const input = parsed.data;
      const db = getDb();
      const requestId = uuidv4();

      const [createdRequest] = await db
        .insert(dataRequests)
        .values({
          id: requestId,
          organizationId: req.user!.id,
          title: input.title,
          description: input.description,
          category: input.category,
          cohortCriteria: input.cohortCriteria,
          requiredSampleSize: input.requiredSampleSize,
          usagePurpose: input.usagePurpose,
          durationDays: input.durationDays,
          budgetUsd: input.budgetUsd,
          status: "OPEN",
        })
        .returning();

      // Match eligible discoverable datasets in requested category
      const candidateDatasets = await db
        .select()
        .from(datasets)
        .where(eq(datasets.category, input.category));

      const matched = candidateDatasets
        .filter((ds) => {
          if (ds.status !== "ACTIVE" || !ds.permissions.allowDiscovery) return false;
          if (input.datasetIds && input.datasetIds.length > 0) {
            return input.datasetIds.includes(ds.id);
          }
          if (ds.qualityScore < input.cohortCriteria.minQualityScore) return false;
          if (ds.recordCount < input.cohortCriteria.minRecordsPerContributor) return false;
          if (!ds.permissions.allowedPurposes.includes(input.usagePurpose)) return false;
          if (input.durationDays > ds.permissions.maxLicenseDays) return false;
          return true;
        })
        .slice(0, input.requiredSampleSize);

      const allUsers = await db.select().from(users);
      const userMap = new Map(allUsers.map((u) => [u.id, u]));
      const perLicenseOfferUsd =
        matched.length > 0
          ? Number((input.budgetUsd / matched.length).toFixed(2))
          : 0;

      const createdLicenses = [];
      const now = new Date();
      const expiresAt = new Date(
        now.getTime() + input.durationDays * 86400_000
      );

      for (const ds of matched) {
        const owner = userMap.get(ds.ownerId);
        if (!owner) continue;

        const licenseId = uuidv4();
        const licenseHash = computeLicenseHash({
          licenseId,
          ownerPseudonymousId: owner.pseudonymousId,
          orgPseudonymousId: req.user!.pseudonymousId,
          datasetSha256: ds.contentSha256,
          usagePurpose: input.usagePurpose,
          expiresAtIso: expiresAt.toISOString(),
        });

        // Respect contributor's manual approval preference & minimum payout guard
        const autoApprove =
          !ds.permissions.requireManualApproval &&
          perLicenseOfferUsd >= ds.permissions.minPayoutUsd;

        const status = autoApprove ? "ACTIVE" : "PENDING";

        const [lic] = await db
          .insert(licenses)
          .values({
            id: licenseId,
            licenseHash,
            requestId,
            datasetId: ds.id,
            ownerId: ds.ownerId,
            organizationId: req.user!.id,
            category: ds.category,
            usagePurpose: input.usagePurpose,
            paymentAmountUsd: perLicenseOfferUsd,
            status,
            startsAt: autoApprove ? now : null,
            expiresAt,
            chainStatus: "NOT_ANCHORED",
          })
          .returning();

        createdLicenses.push(lic);

        if (autoApprove) {
          await db.insert(consentRecords).values({
            id: uuidv4(),
            licenseId,
            ownerId: ds.ownerId,
            action: "GRANTED",
            purpose: input.usagePurpose,
            consentHash: computeConsentHash({
              licenseHash,
              ownerPseudonymousId: owner.pseudonymousId,
              action: "GRANTED",
              purpose: input.usagePurpose,
              timestampIso: now.toISOString(),
            }),
            notes: "Auto-approved via contributor vault policy thresholds",
            chainStatus: "NOT_ANCHORED",
          });
        }
      }

      if (createdLicenses.length > 0) {
        await db
          .update(dataRequests)
          .set({ status: "MATCHED" })
          .where(eq(dataRequests.id, requestId));
      }

      await recordAuditLog({
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: "MARKETPLACE_REQUEST_CREATED",
        resourceType: "DATA_REQUEST",
        resourceId: requestId,
        metadata: {
          category: input.category,
          usagePurpose: input.usagePurpose,
          budgetUsd: input.budgetUsd,
          dispatchedOffers: createdLicenses.length,
        },
        ipAddress: req.ip,
      });

      res.status(201).json({
        request: createdRequest,
        dispatchedLicensesCount: createdLicenses.length,
        licenses: createdLicenses,
      });
    } catch (err) {
      console.error("Create request error:", err);
      res.status(500).json({ error: "Failed to submit data access request" });
    }
  }
);

export default router;
