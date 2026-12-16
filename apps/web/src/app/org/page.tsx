"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Cpu,
  DollarSign,
  FileCheck2,
  Store,
} from "lucide-react";
import { DataCategoryLabels, UsagePurposeLabels, type DataCategory, type UsagePurpose } from "@ovro/shared";
import { AppShell } from "@/components/layout/AppShell";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  StatCard,
  StatusBadge,
} from "@/components/ui/primitives";
import { apiRequest } from "@/lib/api";
import { formatDate, formatUsd } from "@/lib/utils";

interface OrgOverview {
  metrics: {
    openRequestsCount: number;
    totalRequestsCount: number;
    activeLicensesCount: number;
    pendingLicensesCount: number;
    completedComputeJobs: number;
    totalBudgetCommittedUsd: number;
    totalSettledSpendUsd: number;
  };
  requests: Array<{
    id: string;
    title: string;
    category: DataCategory;
    usagePurpose: UsagePurpose;
    requiredSampleSize: number;
    budgetUsd: number;
    status: string;
    createdAt: string;
  }>;
  computeJobs: Array<{
    id: string;
    title: string;
    analysisType: string;
    usagePurpose: UsagePurpose;
    status: string;
    authorizedLicenseIds: string[];
    workerDurationMs: number | null;
    createdAt: string;
  }>;
  distributions: Array<{
    id: string;
    grossAmountUsd: number;
    platformCommissionUsd: number;
    contributorPoolUsd: number;
    chainStatus: string;
    createdAt: string;
  }>;
}

export default function OrganizationDashboardPage() {
  const [data, setData] = useState<OrgOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<OrgOverview>("/api/dashboard/overview")
      .then(setData)
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Failed to load console")
      )
      .finally(() => setLoading(false));
  }, []);

  return (
    <AppShell
      title="Organization Console"
      actions={
        <div className="flex items-center gap-2">
          <Link href="/marketplace">
            <Button variant="secondary" size="sm">
              <Store className="h-3.5 w-3.5" />
              Request Data
            </Button>
          </Link>
          <Link href="/compute">
            <Button size="sm">
              <Cpu className="h-3.5 w-3.5" />
              Run Compute Job
            </Button>
          </Link>
        </div>
      }
    >
      {error && (
        <div className="rounded-md border border-danger/40 bg-danger/10 px-4 py-3 text-xs text-danger">
          {error}
        </div>
      )}

      {loading || !data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-lg border border-border bg-graphite"
            />
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Active Licenses"
              value={data.metrics.activeLicensesCount}
              sublabel={`${data.metrics.pendingLicensesCount} awaiting contributor consent`}
              accent
              icon={<FileCheck2 className="h-4 w-4 text-lime-electric" />}
            />
            <StatCard
              label="Completed Compute Jobs"
              value={data.metrics.completedComputeJobs}
              sublabel="Aggregated outputs with privacy proofs"
              icon={<Cpu className="h-4 w-4" />}
            />
            <StatCard
              label="Committed Budgets"
              value={formatUsd(data.metrics.totalBudgetCommittedUsd)}
              sublabel={`${data.metrics.totalRequestsCount} marketplace requests`}
              icon={<Store className="h-4 w-4" />}
            />
            <StatCard
              label="Settled Revenue Pool"
              value={formatUsd(data.metrics.totalSettledSpendUsd)}
              sublabel="Distributed fairly to contributors"
              icon={<DollarSign className="h-4 w-4" />}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Marketplace Data Access Requests</CardTitle>
                  <CardDescription>
                    Active cohorts and sample-size targets
                  </CardDescription>
                </div>
                <Link href="/marketplace">
                  <Button variant="ghost" size="sm">
                    Marketplace
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.requests.length === 0 ? (
                  <EmptyState
                    title="No requests submitted yet"
                    description="Browse the Data Marketplace to specify category, cohort criteria, sample size, and budget."
                  />
                ) : (
                  data.requests.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-md border border-border bg-obsidian/70 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-offwhite">
                            {r.title}
                          </div>
                          <div className="mt-0.5 text-[11px] text-muted">
                            {DataCategoryLabels[r.category]} ·{" "}
                            {UsagePurposeLabels[r.usagePurpose] || r.usagePurpose}
                          </div>
                        </div>
                        <StatusBadge status={r.status} />
                      </div>
                      <div className="mt-2.5 flex items-center justify-between text-[11px] text-muted">
                        <span>Target sample: {r.requiredSampleSize} contributors</span>
                        <span className="font-mono font-semibold text-lime-electric">
                          {formatUsd(r.budgetUsd)}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Recent Consent-to-Compute Runs</CardTitle>
                  <CardDescription>
                    Isolated Python worker executions and aggregated outputs
                  </CardDescription>
                </div>
                <Link href="/compute">
                  <Button variant="ghost" size="sm">
                    Workbench
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.computeJobs.length === 0 ? (
                  <EmptyState
                    title="No compute jobs executed yet"
                    description="Run privacy-preserving summary statistics, cohort comparisons, or correlations on active licenses."
                  />
                ) : (
                  data.computeJobs.map((job) => (
                    <div
                      key={job.id}
                      className="rounded-md border border-border bg-obsidian/70 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-offwhite">
                            {job.title}
                          </div>
                          <div className="mt-0.5 text-[11px] text-muted">
                            {job.analysisType} ·{" "}
                            {job.authorizedLicenseIds?.length || 0} authorized licenses
                          </div>
                        </div>
                        <StatusBadge status={job.status} />
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-muted">
                        <span>{formatDate(job.createdAt)}</span>
                        {job.workerDurationMs != null && (
                          <span className="font-mono">{job.workerDurationMs}ms</span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </AppShell>
  );
}
