import { Router } from "express";
import { and, desc, eq } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import {
  CreateDatasetSchema,
  UpdateDatasetPermissionsSchema,
  type DatasetPermissions,
} from "@ovro/shared";
import { getDb } from "../db";
import { datasets, licenses, payoutEntries, users } from "../db/schema";
import { recordAuditLog, requireAuth, requireRole } from "../middleware/auth";
import {
  deleteEncryptedDatasetObject,
  encryptAndStoreDataset,
} from "../services/crypto";
import {
  analyzeDatasetRecords,
  generateSyntheticDataset,
} from "../services/synthetic";

const router = Router();

const DEFAULT_PERMISSIONS: DatasetPermissions = {
  allowDiscovery: true,
  requireManualApproval: true,
  allowedPurposes: ["ACADEMIC_RESEARCH", "AI_MODEL_TRAINING", "PRODUCT_ANALYTICS"],
  minPayoutUsd: 10,
  maxLicenseDays: 90,
  allowDifferentialPrivacyCompute: true,
};

router.get("/", requireAuth, requireRole("INDIVIDUAL", "ADMIN"), async (req, res) => {
  try {
    const db = getDb();
    const user = req.user!;

    const rows =
      user.role === "ADMIN"
        ? await db.select().from(datasets).orderBy(desc(datasets.createdAt))
        : await db
            .select()
            .from(datasets)
            .where(eq(datasets.ownerId, user.id))
            .orderBy(desc(datasets.createdAt));

    // Attach active license count and cumulative earnings per dataset
    const allLicenses =
      user.role === "ADMIN"
        ? await db.select().from(licenses)
        : await db.select().from(licenses).where(eq(licenses.ownerId, user.id));

    const allPayouts =
      user.role === "ADMIN"
        ? await db.select().from(payoutEntries)
        : await db
            .select()
            .from(payoutEntries)
            .where(eq(payoutEntries.recipientId, user.id));

    const enriched = rows.map((ds) => {
      const dsLicenses = allLicenses.filter((l) => l.datasetId === ds.id);
      const dsEarnings = allPayouts
        .filter((p) => p.datasetId === ds.id)
        .reduce((sum, p) => sum + p.amountUsd, 0);

      const { encryptedCiphertext: _omit, ...publicDs } = ds;
      return {
        ...publicDs,
        activeLicensesCount: dsLicenses.filter((l) => l.status === "ACTIVE").length,
        pendingLicensesCount: dsLicenses.filter((l) => l.status === "PENDING").length,
        totalEarnedUsd: Number(dsEarnings.toFixed(2)),
      };
    });

    res.json({ datasets: enriched });
  } catch (err) {
    console.error("Vault list error:", err);
    res.status(500).json({ error: "Failed to load Personal Data Vault" });
  }
});

router.post("/", requireAuth, requireRole("INDIVIDUAL"), async (req, res) => {
  try {
    const parsed = CreateDatasetSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid dataset payload",
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const input = parsed.data;
    const isSynthetic = input.generateSynthetic || !input.records;
    const records =
      input.records && input.records.length > 0
        ? input.records
        : generateSyntheticDataset(
            input.category,
            input.syntheticRecordCount || 90
          );

    const analysis = analyzeDatasetRecords(records);
    const datasetId = uuidv4();

    // Encrypt at rest using AES-256-GCM before storing metadata in PostgreSQL
    const encrypted = encryptAndStoreDataset(datasetId, records);

    const permissions: DatasetPermissions =
      input.permissions || DEFAULT_PERMISSIONS;

    const db = getDb();
    const [created] = await db
      .insert(datasets)
      .values({
        id: datasetId,
        ownerId: req.user!.id,
        title: input.title,
        description: input.description,
        category: input.category,
        recordCount: records.length,
        qualityScore: analysis.qualityScore,
        freshnessScore: analysis.freshnessScore,
        estimatedValueUsd: analysis.estimatedValueUsd,
        permissions,
        storageObjectKey: encrypted.storageObjectKey,
        encryptedCiphertext: encrypted.encryptedCiphertext,
        encryptionIv: encrypted.encryptionIv,
        encryptionAuthTag: encrypted.encryptionAuthTag,
        contentSha256: encrypted.contentSha256,
        isSynthetic,
        schemaSummary: analysis.schemaSummary,
        status: "ACTIVE",
      })
      .returning();

    await recordAuditLog({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: "DATASET_INGESTED_ENCRYPTED",
      resourceType: "DATASET",
      resourceId: datasetId,
      metadata: {
        category: input.category,
        recordCount: records.length,
        isSynthetic,
        contentSha256: encrypted.contentSha256,
      },
      ipAddress: req.ip,
    });

    const { encryptedCiphertext: _omitCreated, ...publicCreated } = created;
    res.status(201).json({ dataset: publicCreated });
  } catch (err) {
    console.error("Create dataset error:", err);
    res.status(500).json({ error: "Failed to ingest and encrypt dataset" });
  }
});

router.get("/:id/usage", requireAuth, requireRole("INDIVIDUAL", "ADMIN"), async (req, res) => {
  try {
    const db = getDb();
    const datasetId = String(req.params.id);
    const [ds] = await db
      .select()
      .from(datasets)
      .where(eq(datasets.id, datasetId))
      .limit(1);

    if (!ds) {
      res.status(404).json({ error: "Dataset not found" });
      return;
    }
    if (req.user!.role !== "ADMIN" && ds.ownerId !== req.user!.id) {
      res.status(403).json({ error: "Access denied to this dataset" });
      return;
    }

    const [dsLicenses, dsPayouts, orgs] = await Promise.all([
      db.select().from(licenses).where(eq(licenses.datasetId, ds.id)),
      db.select().from(payoutEntries).where(eq(payoutEntries.datasetId, ds.id)),
      db.select().from(users).where(eq(users.role, "ORGANIZATION")),
    ]);

    const orgMap = new Map(
      orgs.map((o) => [o.id, o.organizationName || o.displayName])
    );

    res.json({
      dataset: ds,
      licenses: dsLicenses.map((l) => ({
        ...l,
        organizationName: orgMap.get(l.organizationId) || "Organization",
      })),
      payouts: dsPayouts,
    });
  } catch (err) {
    console.error("Dataset usage error:", err);
    res.status(500).json({ error: "Failed to fetch dataset usage" });
  }
});

router.patch("/:id/permissions", requireAuth, requireRole("INDIVIDUAL"), async (req, res) => {
  try {
    const parsed = UpdateDatasetPermissionsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid permissions configuration",
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const db = getDb();
    const datasetId = String(req.params.id);
    const [existing] = await db
      .select()
      .from(datasets)
      .where(and(eq(datasets.id, datasetId), eq(datasets.ownerId, req.user!.id)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: "Dataset not found" });
      return;
    }

    const [updated] = await db
      .update(datasets)
      .set({
        permissions: parsed.data.permissions,
        updatedAt: new Date(),
      })
      .where(eq(datasets.id, existing.id))
      .returning();

    await recordAuditLog({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: "DATASET_PERMISSIONS_UPDATED",
      resourceType: "DATASET",
      resourceId: existing.id,
      metadata: { allowedPurposes: parsed.data.permissions.allowedPurposes },
      ipAddress: req.ip,
    });

    res.json({ dataset: updated });
  } catch (err) {
    console.error("Update permissions error:", err);
    res.status(500).json({ error: "Failed to update permissions" });
  }
});

router.patch("/:id/status", requireAuth, requireRole("INDIVIDUAL"), async (req, res) => {
  try {
    const nextStatus = req.body?.status;
    if (nextStatus !== "ACTIVE" && nextStatus !== "PAUSED") {
      res.status(400).json({ error: "Status must be ACTIVE or PAUSED" });
      return;
    }

    const db = getDb();
    const datasetId = String(req.params.id);
    const [existing] = await db
      .select()
      .from(datasets)
      .where(and(eq(datasets.id, datasetId), eq(datasets.ownerId, req.user!.id)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: "Dataset not found" });
      return;
    }

    const [updated] = await db
      .update(datasets)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(datasets.id, existing.id))
      .returning();

    res.json({ dataset: updated });
  } catch (err) {
    console.error("Update dataset status error:", err);
    res.status(500).json({ error: "Failed to update dataset status" });
  }
});

router.delete("/:id", requireAuth, requireRole("INDIVIDUAL"), async (req, res) => {
  try {
    const db = getDb();
    const datasetId = String(req.params.id);
    const [existing] = await db
      .select()
      .from(datasets)
      .where(and(eq(datasets.id, datasetId), eq(datasets.ownerId, req.user!.id)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: "Dataset not found" });
      return;
    }

    deleteEncryptedDatasetObject(existing.storageObjectKey);
    await db.delete(datasets).where(eq(datasets.id, existing.id));

    await recordAuditLog({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: "DATASET_DELETED",
      resourceType: "DATASET",
      resourceId: existing.id,
      ipAddress: req.ip,
    });

    res.json({ deleted: true, id: existing.id });
  } catch (err) {
    console.error("Delete dataset error:", err);
    res.status(500).json({ error: "Failed to delete dataset" });
  }
});

export default router;
