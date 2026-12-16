import { Router } from "express";
import { desc, eq } from "drizzle-orm";
import { getDb } from "../db";
import {
  computeJobs,
  datasets,
  payoutEntries,
  revenueDistributions,
  users,
} from "../db/schema";
import { requireAuth } from "../middleware/auth";
import {
  calculateFairDistribution,
  getActiveRevenueConfig,
} from "../services/revenue";

const router = Router();

router.get("/config", requireAuth, async (_req, res) => {
  try {
    const cfg = await getActiveRevenueConfig();
    res.json({ config: cfg });
  } catch (err) {
    console.error("Revenue config error:", err);
    res.status(500).json({ error: "Failed to fetch revenue configuration" });
  }
});

router.get("/ledger", requireAuth, async (req, res) => {
  try {
    const db = getDb();
    const user = req.user!;
    const cfg = await getActiveRevenueConfig();

    const [allDistributions, allPayouts, allUsers, allDatasets, allJobs] =
      await Promise.all([
        db
          .select()
          .from(revenueDistributions)
          .orderBy(desc(revenueDistributions.createdAt)),
        db.select().from(payoutEntries).orderBy(desc(payoutEntries.createdAt)),
        db.select().from(users),
        db.select().from(datasets),
        db.select().from(computeJobs),
      ]);

    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    const datasetMap = new Map(allDatasets.map((d) => [d.id, d]));
    const jobMap = new Map(allJobs.map((j) => [j.id, j]));

    if (user.role === "INDIVIDUAL") {
      const myPayouts = allPayouts.filter((p) => p.recipientId === user.id);
      const distMap = new Map(allDistributions.map((d) => [d.id, d]));
      const totalEarnedUsd = Number(
        myPayouts.reduce((s, p) => s + p.amountUsd, 0).toFixed(2)
      );

      res.json({
        config: cfg,
        summary: {
          totalEarnedUsd,
          payoutCount: myPayouts.length,
          averageSharePct:
            myPayouts.length > 0
              ? Number(
                  (
                    myPayouts.reduce((s, p) => s + p.sharePct, 0) /
                    myPayouts.length
                  ).toFixed(2)
                )
              : 0,
        },
        payouts: myPayouts.map((p) => {
          const dist = distMap.get(p.distributionId);
          const org = dist ? userMap.get(dist.organizationId) : null;
          const ds = datasetMap.get(p.datasetId);
          const job = dist?.computeJobId ? jobMap.get(dist.computeJobId) : null;
          return {
            ...p,
            datasetTitle: ds?.title || "Dataset",
            category: ds?.category || "UNKNOWN",
            organizationName:
              org?.organizationName || org?.displayName || "Organization",
            computeJobTitle: job?.title || "Licensed Compute Distribution",
            grossPoolUsd: dist?.contributorPoolUsd || 0,
            platformCommissionBps: dist?.platformCommissionBps || cfg.platformCommissionBps,
            distributionChainStatus: dist?.chainStatus || "CONFIG_REQUIRED",
          };
        }),
      });
      return;
    }

    const scopedDistributions =
      user.role === "ORGANIZATION"
        ? allDistributions.filter((d) => d.organizationId === user.id)
        : allDistributions;

    res.json({
      config: cfg,
      summary: {
        totalGrossUsd: Number(
          scopedDistributions.reduce((s, d) => s + d.grossAmountUsd, 0).toFixed(2)
        ),
        totalCommissionUsd: Number(
          scopedDistributions
            .reduce((s, d) => s + d.platformCommissionUsd, 0)
            .toFixed(2)
        ),
        totalContributorPoolUsd: Number(
          scopedDistributions
            .reduce((s, d) => s + d.contributorPoolUsd, 0)
            .toFixed(2)
        ),
        distributionsCount: scopedDistributions.length,
      },
      distributions: scopedDistributions.map((d) => {
        const entries = allPayouts.filter((p) => p.distributionId === d.id);
        const org = userMap.get(d.organizationId);
        const job = d.computeJobId ? jobMap.get(d.computeJobId) : null;
        return {
          ...d,
          organizationName:
            org?.organizationName || org?.displayName || "Organization",
          computeJobTitle: job?.title || "Data Pool Settlement",
          recipientsCount: entries.length,
          entries: entries.map((e) => {
            const recipient = userMap.get(e.recipientId);
            return {
              ...e,
              recipientPseudonymousId:
                recipient?.pseudonymousId || "ovro_pid_unknown",
              datasetTitle: datasetMap.get(e.datasetId)?.title || "Dataset",
            };
          }),
        };
      }),
    });
  } catch (err) {
    console.error("Revenue ledger error:", err);
    res.status(500).json({ error: "Failed to fetch revenue ledger" });
  }
});

router.post("/simulate", requireAuth, async (req, res) => {
  try {
    const grossAmountUsd = Number(req.body?.grossAmountUsd || 500);
    const contributors = Array.isArray(req.body?.contributors)
      ? req.body.contributors
      : [];

    if (contributors.length === 0) {
      res.status(400).json({ error: "Provide at least one contributor sample" });
      return;
    }

    const cfg = await getActiveRevenueConfig();
    const breakdown = calculateFairDistribution(grossAmountUsd, contributors, cfg);
    res.json({ config: cfg, breakdown });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Simulation failed",
    });
  }
});

export default router;
