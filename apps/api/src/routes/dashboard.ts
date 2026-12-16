import { Router } from "express";
import { desc, eq } from "drizzle-orm";
import { getDb } from "../db";
import {
  auditLogs,
  computeJobs,
  dataRequests,
  datasets,
  licenses,
  payoutEntries,
  revenueDistributions,
  users,
} from "../db/schema";
import { requireAuth } from "../middleware/auth";
import { getStellarConfigStatus } from "../services/stellar";

const router = Router();

router.get("/overview", requireAuth, async (req, res) => {
  try {
    const db = getDb();
    const user = req.user!;

    if (user.role === "INDIVIDUAL") {
      const [userDatasets, userLicenses, userPayouts, allOrgs, allJobs] =
        await Promise.all([
          db
            .select({
              id: datasets.id,
              title: datasets.title,
              category: datasets.category,
              recordCount: datasets.recordCount,
              qualityScore: datasets.qualityScore,
              freshnessScore: datasets.freshnessScore,
              estimatedValueUsd: datasets.estimatedValueUsd,
              status: datasets.status,
              createdAt: datasets.createdAt,
            })
            .from(datasets)
            .where(eq(datasets.ownerId, user.id))
            .orderBy(desc(datasets.createdAt)),
          db
            .select()
            .from(licenses)
            .where(eq(licenses.ownerId, user.id))
            .orderBy(desc(licenses.createdAt)),
          db
            .select()
            .from(payoutEntries)
            .where(eq(payoutEntries.recipientId, user.id))
            .orderBy(desc(payoutEntries.createdAt)),
          db
            .select({
              id: users.id,
              displayName: users.displayName,
              organizationName: users.organizationName,
            })
            .from(users)
            .where(eq(users.role, "ORGANIZATION")),
          db
            .select({
              id: computeJobs.id,
              title: computeJobs.title,
              analysisType: computeJobs.analysisType,
              usagePurpose: computeJobs.usagePurpose,
              organizationId: computeJobs.organizationId,
              status: computeJobs.status,
              authorizedLicenseIds: computeJobs.authorizedLicenseIds,
              completedAt: computeJobs.completedAt,
              createdAt: computeJobs.createdAt,
            })
            .from(computeJobs)
            .orderBy(desc(computeJobs.createdAt)),
        ]);

      const orgMap = new Map(
        allOrgs.map((o) => [o.id, o.organizationName || o.displayName])
      );
      const datasetMap = new Map(userDatasets.map((d) => [d.id, d.title]));
      const userLicenseIds = new Set(userLicenses.map((l) => l.id));

      const totalEarningsUsd = Number(
        userPayouts.reduce((sum, p) => sum + p.amountUsd, 0).toFixed(2)
      );
      const activeLicenses = userLicenses.filter((l) => l.status === "ACTIVE");
      const pendingLicenses = userLicenses.filter((l) => l.status === "PENDING");
      const revokedLicenses = userLicenses.filter((l) => l.status === "REVOKED");

      const usageHistory = allJobs
        .filter((j) =>
          (j.authorizedLicenseIds || []).some((id) => userLicenseIds.has(id))
        )
        .slice(0, 12)
        .map((j) => ({
          id: j.id,
          title: j.title,
          analysisType: j.analysisType,
          usagePurpose: j.usagePurpose,
          organizationName: orgMap.get(j.organizationId) || "Organization",
          status: j.status,
          completedAt: j.completedAt || j.createdAt,
        }));

      // Build monthly/daily earnings trend for chart
      const earningsByDay = new Map<string, number>();
      for (const p of userPayouts) {
        const day = new Date(p.createdAt).toISOString().slice(0, 10);
        earningsByDay.set(day, Number(((earningsByDay.get(day) || 0) + p.amountUsd).toFixed(2)));
      }
      const earningsSeries = Array.from(earningsByDay.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, amountUsd]) => ({ date, amountUsd }));

      const categoryBreakdown = userDatasets.reduce<
        Record<string, { count: number; records: number; valueUsd: number }>
      >((acc, ds) => {
        if (!acc[ds.category]) {
          acc[ds.category] = { count: 0, records: 0, valueUsd: 0 };
        }
        acc[ds.category].count += 1;
        acc[ds.category].records += ds.recordCount;
        acc[ds.category].valueUsd = Number(
          (acc[ds.category].valueUsd + ds.estimatedValueUsd).toFixed(2)
        );
        return acc;
      }, {});

      res.json({
        role: "INDIVIDUAL",
        metrics: {
          totalEarningsUsd,
          totalDatasets: userDatasets.length,
          totalRecordsContributed: userDatasets.reduce(
            (sum, d) => sum + d.recordCount,
            0
          ),
          averageQualityScore:
            userDatasets.length > 0
              ? Number(
                  (
                    userDatasets.reduce((sum, d) => sum + d.qualityScore, 0) /
                    userDatasets.length
                  ).toFixed(1)
                )
              : 0,
          activeLicensesCount: activeLicenses.length,
          pendingRequestsCount: pendingLicenses.length,
          revokedLicensesCount: revokedLicenses.length,
          computeRunsAuthorized: usageHistory.length,
        },
        datasets: userDatasets.slice(0, 6),
        pendingRequests: pendingLicenses.slice(0, 5).map((l) => ({
          ...l,
          organizationName: orgMap.get(l.organizationId) || "Organization",
          datasetTitle: datasetMap.get(l.datasetId) || "Dataset",
        })),
        activeLicenses: activeLicenses.slice(0, 6).map((l) => ({
          ...l,
          organizationName: orgMap.get(l.organizationId) || "Organization",
          datasetTitle: datasetMap.get(l.datasetId) || "Dataset",
        })),
        recentTransactions: userPayouts.slice(0, 8).map((p) => ({
          ...p,
          datasetTitle: datasetMap.get(p.datasetId) || "Dataset",
        })),
        usageHistory,
        earningsSeries,
        categoryBreakdown,
        stellarStatus: getStellarConfigStatus(),
      });
      return;
    }

    if (user.role === "ORGANIZATION") {
      const [orgRequests, orgLicenses, orgJobs, orgDistributions] =
        await Promise.all([
          db
            .select()
            .from(dataRequests)
            .where(eq(dataRequests.organizationId, user.id))
            .orderBy(desc(dataRequests.createdAt)),
          db
            .select()
            .from(licenses)
            .where(eq(licenses.organizationId, user.id))
            .orderBy(desc(licenses.createdAt)),
          db
            .select({
              id: computeJobs.id,
              title: computeJobs.title,
              analysisType: computeJobs.analysisType,
              usagePurpose: computeJobs.usagePurpose,
              status: computeJobs.status,
              authorizedLicenseIds: computeJobs.authorizedLicenseIds,
              workerDurationMs: computeJobs.workerDurationMs,
              createdAt: computeJobs.createdAt,
            })
            .from(computeJobs)
            .where(eq(computeJobs.organizationId, user.id))
            .orderBy(desc(computeJobs.createdAt)),
          db
            .select()
            .from(revenueDistributions)
            .where(eq(revenueDistributions.organizationId, user.id))
            .orderBy(desc(revenueDistributions.createdAt)),
        ]);

      const totalSpentUsd = Number(
        orgDistributions.reduce((sum, d) => sum + d.grossAmountUsd, 0).toFixed(2)
      );

      res.json({
        role: "ORGANIZATION",
        metrics: {
          openRequestsCount: orgRequests.filter((r) => r.status === "OPEN").length,
          totalRequestsCount: orgRequests.length,
          activeLicensesCount: orgLicenses.filter((l) => l.status === "ACTIVE")
            .length,
          pendingLicensesCount: orgLicenses.filter((l) => l.status === "PENDING")
            .length,
          completedComputeJobs: orgJobs.filter((j) => j.status === "COMPLETED")
            .length,
          totalBudgetCommittedUsd: Number(
            orgRequests.reduce((sum, r) => sum + r.budgetUsd, 0).toFixed(2)
          ),
          totalSettledSpendUsd: totalSpentUsd,
        },
        requests: orgRequests.slice(0, 8),
        licenses: orgLicenses.slice(0, 8),
        computeJobs: orgJobs.slice(0, 8),
        distributions: orgDistributions.slice(0, 8),
        stellarStatus: getStellarConfigStatus(),
      });
      return;
    }

    // ADMIN overview
    const [allUsers, allDatasets, allLicenses, allJobs, allDistributions, recentLogs] =
      await Promise.all([
        db.select().from(users),
        db.select().from(datasets),
        db.select().from(licenses),
        db.select().from(computeJobs),
        db.select().from(revenueDistributions),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(25),
      ]);

    const totalGrossVolumeUsd = Number(
      allDistributions.reduce((s, d) => s + d.grossAmountUsd, 0).toFixed(2)
    );
    const totalCommissionUsd = Number(
      allDistributions.reduce((s, d) => s + d.platformCommissionUsd, 0).toFixed(2)
    );
    const totalContributorPayoutsUsd = Number(
      allDistributions.reduce((s, d) => s + d.contributorPoolUsd, 0).toFixed(2)
    );

    res.json({
      role: "ADMIN",
      metrics: {
        totalUsers: allUsers.length,
        individualsCount: allUsers.filter((u) => u.role === "INDIVIDUAL").length,
        organizationsCount: allUsers.filter((u) => u.role === "ORGANIZATION").length,
        totalDatasets: allDatasets.length,
        totalRecordsStored: allDatasets.reduce((s, d) => s + d.recordCount, 0),
        activeLicensesCount: allLicenses.filter((l) => l.status === "ACTIVE").length,
        revokedLicensesCount: allLicenses.filter((l) => l.status === "REVOKED").length,
        completedComputeJobs: allJobs.filter((j) => j.status === "COMPLETED").length,
        totalGrossVolumeUsd,
        totalCommissionUsd,
        totalContributorPayoutsUsd,
      },
      recentAuditLogs: recentLogs,
      stellarStatus: getStellarConfigStatus(),
    });
  } catch (err) {
    console.error("Dashboard overview error:", err);
    res.status(500).json({ error: "Failed to load dashboard overview" });
  }
});

export default router;
