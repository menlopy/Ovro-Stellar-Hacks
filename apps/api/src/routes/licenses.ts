import { Router } from "express";
import { and, desc, eq } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { RevokeLicenseSchema } from "@ovro/shared";
import { getDb } from "../db";
import {
  consentRecords,
  datasets,
  licenses,
  users,
} from "../db/schema";
import { recordAuditLog, requireAuth, requireRole } from "../middleware/auth";
import { computeConsentHash } from "../services/crypto";

const router = Router();

router.get("/", requireAuth, async (req, res) => {
  try {
    const db = getDb();
    const user = req.user!;
    const statusFilter = req.query.status as string | undefined;

    const rawLicenses =
      user.role === "ADMIN"
        ? await db.select().from(licenses).orderBy(desc(licenses.createdAt))
        : user.role === "ORGANIZATION"
        ? await db
            .select()
            .from(licenses)
            .where(eq(licenses.organizationId, user.id))
            .orderBy(desc(licenses.createdAt))
        : await db
            .select()
            .from(licenses)
            .where(eq(licenses.ownerId, user.id))
            .orderBy(desc(licenses.createdAt));

    const [allUsers, allDatasets, allConsents] = await Promise.all([
      db.select().from(users),
      db.select().from(datasets),
      db.select().from(consentRecords).orderBy(desc(consentRecords.createdAt)),
    ]);

    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    const datasetMap = new Map(allDatasets.map((d) => [d.id, d]));

    const now = Date.now();
    const enriched = rawLicenses
      .map((lic) => {
        const effectiveStatus =
          lic.status === "ACTIVE" && new Date(lic.expiresAt).getTime() <= now
            ? "EXPIRED"
            : lic.status;
        const org = userMap.get(lic.organizationId);
        const owner = userMap.get(lic.ownerId);
        const ds = datasetMap.get(lic.datasetId);

        return {
          ...lic,
          status: effectiveStatus,
          organizationName: org?.organizationName || org?.displayName || "Organization",
          organizationVerified: org?.kybVerified || false,
          ownerPseudonymousId: owner?.pseudonymousId || "unknown",
          // Only reveal owner's displayName to the owner themselves or Admin (privacy minimization for orgs)
          ownerDisplayName:
            user.role === "ORGANIZATION"
              ? `Contributor ${owner?.pseudonymousId.slice(-8) || ""}`
              : owner?.displayName || "Contributor",
          datasetTitle: ds?.title || "Encrypted Dataset",
          datasetRecordCount: ds?.recordCount || 0,
          datasetQualityScore: ds?.qualityScore || 0,
          consentHistory: allConsents.filter((c) => c.licenseId === lic.id),
        };
      })
      .filter((l) =>
        statusFilter && statusFilter !== "ALL" ? l.status === statusFilter : true
      );

    res.json({ licenses: enriched });
  } catch (err) {
    console.error("List licenses error:", err);
    res.status(500).json({ error: "Failed to load licenses" });
  }
});

router.post(
  "/:id/approve",
  requireAuth,
  requireRole("INDIVIDUAL"),
  async (req, res) => {
    try {
      const db = getDb();
      const licenseId = String(req.params.id);
      const [lic] = await db
        .select()
        .from(licenses)
        .where(and(eq(licenses.id, licenseId), eq(licenses.ownerId, req.user!.id)))
        .limit(1);

      if (!lic) {
        res.status(404).json({ error: "License request not found" });
        return;
      }
      if (lic.status !== "PENDING") {
        res.status(400).json({
          error: `Only PENDING licenses can be approved (current status: ${lic.status})`,
        });
        return;
      }

      const now = new Date();
      const [updated] = await db
        .update(licenses)
        .set({
          status: "ACTIVE",
          startsAt: now,
        })
        .where(eq(licenses.id, lic.id))
        .returning();

      const consentHash = computeConsentHash({
        licenseHash: lic.licenseHash,
        ownerPseudonymousId: req.user!.pseudonymousId,
        action: "GRANTED",
        purpose: lic.usagePurpose,
        timestampIso: now.toISOString(),
      });

      const [consent] = await db
        .insert(consentRecords)
        .values({
          id: uuidv4(),
          licenseId: lic.id,
          ownerId: req.user!.id,
          action: "GRANTED",
          purpose: lic.usagePurpose,
          consentHash,
          notes: "Explicit contributor consent granted via OVRO Consent Manager",
          chainStatus: "NOT_ANCHORED",
        })
        .returning();

      await recordAuditLog({
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: "LICENSE_APPROVED",
        resourceType: "LICENSE",
        resourceId: lic.id,
        metadata: {
          licenseHash: lic.licenseHash,
          purpose: lic.usagePurpose,
          consentHash,
        },
        ipAddress: req.ip,
      });

      res.json({ license: updated, consentRecord: consent });
    } catch (err) {
      console.error("Approve license error:", err);
      res.status(500).json({ error: "Failed to approve license" });
    }
  }
);

router.post(
  "/:id/reject",
  requireAuth,
  requireRole("INDIVIDUAL"),
  async (req, res) => {
    try {
      const db = getDb();
      const licenseId = String(req.params.id);
      const reason =
        typeof req.body?.reason === "string" && req.body.reason.trim()
          ? req.body.reason.trim()
          : "Declined by data owner";

      const [lic] = await db
        .select()
        .from(licenses)
        .where(and(eq(licenses.id, licenseId), eq(licenses.ownerId, req.user!.id)))
        .limit(1);

      if (!lic) {
        res.status(404).json({ error: "License request not found" });
        return;
      }
      if (lic.status !== "PENDING") {
        res.status(400).json({
          error: `Only PENDING licenses can be rejected (current status: ${lic.status})`,
        });
        return;
      }

      const now = new Date();
      const [updated] = await db
        .update(licenses)
        .set({
          status: "REJECTED",
          revocationReason: reason,
        })
        .where(eq(licenses.id, lic.id))
        .returning();

      const consentHash = computeConsentHash({
        licenseHash: lic.licenseHash,
        ownerPseudonymousId: req.user!.pseudonymousId,
        action: "REJECTED",
        purpose: lic.usagePurpose,
        timestampIso: now.toISOString(),
      });

      const [consent] = await db
        .insert(consentRecords)
        .values({
          id: uuidv4(),
          licenseId: lic.id,
          ownerId: req.user!.id,
          action: "REJECTED",
          purpose: lic.usagePurpose,
          consentHash,
          notes: reason,
          chainStatus: "NOT_ANCHORED",
        })
        .returning();

      await recordAuditLog({
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: "LICENSE_REJECTED",
        resourceType: "LICENSE",
        resourceId: lic.id,
        metadata: { reason },
        ipAddress: req.ip,
      });

      res.json({ license: updated, consentRecord: consent });
    } catch (err) {
      console.error("Reject license error:", err);
      res.status(500).json({ error: "Failed to reject license" });
    }
  }
);

router.post(
  "/:id/revoke",
  requireAuth,
  requireRole("INDIVIDUAL", "ADMIN"),
  async (req, res) => {
    try {
      const parsed = RevokeLicenseSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "A revocation reason (min 3 chars) is required",
        });
        return;
      }

      const db = getDb();
      const licenseId = String(req.params.id);
      const [lic] = await db
        .select()
        .from(licenses)
        .where(eq(licenses.id, licenseId))
        .limit(1);

      if (!lic) {
        res.status(404).json({ error: "License not found" });
        return;
      }
      if (req.user!.role !== "ADMIN" && lic.ownerId !== req.user!.id) {
        res.status(403).json({ error: "Not authorized to revoke this license" });
        return;
      }
      if (lic.status !== "ACTIVE") {
        res.status(400).json({
          error: `Only ACTIVE licenses can be revoked (current status: ${lic.status})`,
        });
        return;
      }

      const now = new Date();
      const [updated] = await db
        .update(licenses)
        .set({
          status: "REVOKED",
          revokedAt: now,
          revocationReason: parsed.data.reason,
        })
        .where(eq(licenses.id, lic.id))
        .returning();

      const consentHash = computeConsentHash({
        licenseHash: lic.licenseHash,
        ownerPseudonymousId: req.user!.pseudonymousId,
        action: "REVOKED",
        purpose: lic.usagePurpose,
        timestampIso: now.toISOString(),
      });

      const [consent] = await db
        .insert(consentRecords)
        .values({
          id: uuidv4(),
          licenseId: lic.id,
          ownerId: lic.ownerId,
          action: "REVOKED",
          purpose: lic.usagePurpose,
          consentHash,
          notes: parsed.data.reason,
          chainStatus: "NOT_ANCHORED",
        })
        .returning();

      await recordAuditLog({
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: "LICENSE_REVOKED",
        resourceType: "LICENSE",
        resourceId: lic.id,
        metadata: {
          reason: parsed.data.reason,
          consentHash,
          revokedAt: now.toISOString(),
        },
        ipAddress: req.ip,
      });

      res.json({
        license: updated,
        consentRecord: consent,
        revocationSemanticsNotice:
          "Future access and Consent-to-Compute executions using this license are blocked immediately. Revocation prevents all subsequent authorized processing, but cannot retroactively erase previously delivered aggregate outputs or externally copied data.",
      });
    } catch (err) {
      console.error("Revoke license error:", err);
      res.status(500).json({ error: "Failed to revoke license" });
    }
  }
);

export default router;
