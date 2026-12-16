import { Router } from "express";
import { desc, eq } from "drizzle-orm";
import { UpdateRevenueConfigSchema } from "@ovro/shared";
import { getDb, getDbMode } from "../db";
import {
  auditLogs,
  computeJobs,
  datasets,
  licenses,
  revenueConfigs,
  revenueDistributions,
  users,
} from "../db/schema";
import { recordAuditLog, requireAuth, requireRole } from "../middleware/auth";
import { getActiveRevenueConfig } from "../services/revenue";
import { getStellarConfigStatus } from "../services/stellar";

const router = Router();

router.get("/operations", requireAuth, requireRole("ADMIN"), async (_req, res) => {
  try {
    const db = getDb();
    const [
      allUsers,
      allDatasets,
      allLicenses,
      allJobs,
      allDistributions,
      recentAudit,
      revConfig,
    ] = await Promise.all([
      db.select().from(users).orderBy(desc(users.createdAt)),
      db.select().from(datasets),
      db.select().from(licenses),
      db.select().from(computeJobs).orderBy(desc(computeJobs.createdAt)),
      db.select().from(revenueDistributions).orderBy(desc(revenueDistributions.createdAt)),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(60),
      getActiveRevenueConfig(),
    ]);

    res.json({
      system: {
        databaseMode: getDbMode(),
        stellar: getStellarConfigStatus(),
      },
      revenueConfig: revConfig,
      users: allUsers.map((u) => ({
        id: u.id,
        email: u.email,
        displayName: u.displayName,
        role: u.role,
        pseudonymousId: u.pseudonymousId,
        stellarPublicKey: u.stellarPublicKey,
        organizationName: u.organizationName,
        organizationDomain: u.organizationDomain,
        kybVerified: u.kybVerified,
        createdAt: u.createdAt,
      })),
      totals: {
        users: allUsers.length,
        datasets: allDatasets.length,
        records: allDatasets.reduce((s, d) => s + d.recordCount, 0),
        licenses: allLicenses.length,
        activeLicenses: allLicenses.filter((l) => l.status === "ACTIVE").length,
        revokedLicenses: allLicenses.filter((l) => l.status === "REVOKED").length,
        computeJobs: allJobs.length,
        grossVolumeUsd: Number(
          allDistributions.reduce((s, d) => s + d.grossAmountUsd, 0).toFixed(2)
        ),
        commissionUsd: Number(
          allDistributions
            .reduce((s, d) => s + d.platformCommissionUsd, 0)
            .toFixed(2)
        ),
      },
      auditLogs: recentAudit,
    });
  } catch (err) {
    console.error("Admin operations error:", err);
    res.status(500).json({ error: "Failed to load admin operations console" });
  }
});

router.patch(
  "/users/:id/verify-kyb",
  requireAuth,
  requireRole("ADMIN"),
  async (req, res) => {
    try {
      const db = getDb();
      const userId = String(req.params.id);
      const verified = Boolean(req.body?.kybVerified);

      const [updated] = await db
        .update(users)
        .set({ kybVerified: verified })
        .where(eq(users.id, userId))
        .returning();

      if (!updated) {
        res.status(404).json({ error: "User not found" });
        return;
      }

      await recordAuditLog({
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: verified ? "ORG_KYB_VERIFIED" : "ORG_KYB_REVOKED",
        resourceType: "USER",
        resourceId: userId,
        ipAddress: req.ip,
      });

      res.json({ user: updated });
    } catch (err) {
      console.error("KYB verify error:", err);
      res.status(500).json({ error: "Failed to update KYB status" });
    }
  }
);

router.put(
  "/revenue-config",
  requireAuth,
  requireRole("ADMIN"),
  async (req, res) => {
    try {
      const parsed = UpdateRevenueConfigSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "Invalid revenue configuration",
          details: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const sum =
        parsed.data.qualityWeight +
        parsed.data.quantityWeight +
        parsed.data.freshnessWeight +
        parsed.data.relevanceWeight;
      if (sum <= 0) {
        res
          .status(400)
          .json({ error: "Sum of contributor weights must be greater than 0" });
        return;
      }

      const db = getDb();
      await getActiveRevenueConfig();

      const [updated] = await db
        .update(revenueConfigs)
        .set({
          platformCommissionBps: parsed.data.platformCommissionBps,
          qualityWeight: parsed.data.qualityWeight,
          quantityWeight: parsed.data.quantityWeight,
          freshnessWeight: parsed.data.freshnessWeight,
          relevanceWeight: parsed.data.relevanceWeight,
          updatedBy: req.user!.id,
          updatedAt: new Date(),
        })
        .where(eq(revenueConfigs.id, "default"))
        .returning();

      await recordAuditLog({
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: "REVENUE_CONFIG_UPDATED",
        resourceType: "REVENUE_CONFIG",
        resourceId: "default",
        metadata: parsed.data,
        ipAddress: req.ip,
      });

      res.json({ config: updated });
    } catch (err) {
      console.error("Update revenue config error:", err);
      res.status(500).json({ error: "Failed to update revenue configuration" });
    }
  }
);

export default router;
