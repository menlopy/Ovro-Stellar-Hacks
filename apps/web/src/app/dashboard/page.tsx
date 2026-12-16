"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  Activity,
  ArrowUpRight,
  Check,
  Clock,
  Cpu,
  Database,
  DollarSign,
  FileCheck2,
  X,
} from "lucide-react";
import { DataCategoryLabels, UsagePurposeLabels, type DataCategory, type UsagePurpose } from "@ovro/shared";

const EarningsBarChart = dynamic(
  () => import("@/components/charts/EarningsBarChart"),
  {
    ssr: false,
    loading: () => (
      <div className="h-60 w-full animate-pulse rounded-md border border-border bg-obsidian/50" />
    ),
  }
);
import { AppShell } from "@/components/layout/AppShell";
import {
  Badge,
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
import { formatDate, formatNumber, formatUsd } from "@/lib/utils";

interface IndividualOverview {
  metrics: {
    totalEarningsUsd: number;
    totalDatasets: number;
    totalRecordsContributed: number;
    averageQualityScore: number;
    activeLicensesCount: number;
    pendingRequestsCount: number;
    revokedLicensesCount: number;
    computeRunsAuthorized: number;
  };
  datasets: Array<{
    id: string;
    title: string;
    category: DataCategory;
    recordCount: number;
    qualityScore: number;
    freshnessScore: number;
    estimatedValueUsd: number;
    status: string;
  }>;
  pendingRequests: Array<{
    id: string;
    organizationName: string;
    datasetTitle: string;
    usagePurpose: UsagePurpose;
    paymentAmountUsd: number;
    expiresAt: string;
  }>;
  activeLicenses: Array<{
    id: string;
    organizationName: string;
    datasetTitle: string;
    usagePurpose: UsagePurpose;
    paymentAmountUsd: number;
    expiresAt: string;
    chainStatus: string;
  }>;
  recentTransactions: Array<{
    id: string;
    datasetTitle: string;
    amountUsd: number;
    sharePct: number;
    status: string;
    createdAt: string;
  }>;
  usageHistory: Array<{
    id: string;
    title: string;
    analysisType: string;
    usagePurpose: UsagePurpose;
    organizationName: string;
    status: string;
    completedAt: string;
  }>;
  earningsSeries: Array<{ date: string; amountUsd: number }>;
  categoryBreakdown: Record<
    string,
    { count: number; records: number; valueUsd: number }
  >;
}

export default function IndividualDashboardPage() {
  const [data, setData] = useState<IndividualOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiRequest<IndividualOverview>("/api/dashboard/overview");
      setData(res);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleDecision = async (licenseId: string, action: "approve" | "reject") => {
    setBusyId(licenseId);
    try {
      await apiRequest(`/api/licenses/${licenseId}/${action}`, {
        method: "POST",
        body: JSON.stringify(
          action === "reject" ? { reason: "Declined from dashboard" } : {}
        ),
      });
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppShell
      title="Overview"
      actions={
        <Link href="/vault">
          <Button size="sm">
            <Database className="h-3.5 w-3.5" />
            Add Dataset
          </Button>
        </Link>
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
          {/* KPI Metrics */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Total Earnings"
              value={formatUsd(data.metrics.totalEarningsUsd)}
              sublabel="Fair Revenue Engine"
              accent
              icon={<DollarSign className="h-4 w-4 text-lime-electric" />}
            />
            <StatCard
              label="Vault Assets"
              value={data.metrics.totalDatasets}
              sublabel={`${formatNumber(data.metrics.totalRecordsContributed)} rows · Q ${data.metrics.averageQualityScore}`}
              icon={<Database className="h-4 w-4" />}
            />
            <StatCard
              label="Active Licenses"
              value={data.metrics.activeLicensesCount}
              sublabel={`${data.metrics.pendingRequestsCount} pending · ${data.metrics.revokedLicensesCount} revoked`}
              icon={<FileCheck2 className="h-4 w-4" />}
            />
            <StatCard
              label="Compute Runs"
              value={data.metrics.computeRunsAuthorized}
              sublabel="0 raw rows disclosed"
              icon={<Cpu className="h-4 w-4" />}
            />
          </div>

          {/* Pending Requests + Earnings Chart */}
          <div className="grid gap-6 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader>
                <div>
                  <CardTitle>Earnings History</CardTitle>
                </div>
                <Link href="/earnings">
                  <Button variant="ghost" size="sm">
                    Ledger
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </CardHeader>
              <CardContent>
                {data.earningsSeries.length === 0 ? (
                  <EmptyState
                    title="No payouts recorded yet"
                    description="Approve a data license request to begin earning when organizations run authorized analyses."
                  />
                ) : (
                  <EarningsBarChart data={data.earningsSeries} />
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader>
                <div>
                  <CardTitle>Pending Requests</CardTitle>
                </div>
                <Badge variant="warning">
                  {data.metrics.pendingRequestsCount} Pending
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.pendingRequests.length === 0 ? (
                  <EmptyState
                    title="All caught up"
                    description="No organizations are currently waiting on your consent decision."
                  />
                ) : (
                  data.pendingRequests.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-md border border-border bg-obsidian/70 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-offwhite">
                            {req.organizationName}
                          </div>
                          <div className="text-[11px] text-muted">
                            {req.datasetTitle}
                          </div>
                        </div>
                        <span className="font-mono text-xs font-semibold text-lime-electric tabular-nums">
                          {formatUsd(req.paymentAmountUsd)}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                        <Badge variant="muted">
                          {UsagePurposeLabels[req.usagePurpose] || req.usagePurpose}
                        </Badge>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          Expires {formatDate(req.expiresAt)}
                        </span>
                      </div>
                      <div className="mt-3 flex items-center gap-2">
                        <Button
                          size="sm"
                          className="flex-1"
                          disabled={busyId === req.id}
                          onClick={() => handleDecision(req.id, "approve")}
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="flex-1"
                          disabled={busyId === req.id}
                          onClick={() => handleDecision(req.id, "reject")}
                        >
                          <X className="h-3.5 w-3.5" />
                          Decline
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {/* Active Licenses & Usage History */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Active Licenses</CardTitle>
                </div>
                <Link href="/licenses">
                  <Button variant="ghost" size="sm">
                    Manage
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {data.activeLicenses.length === 0 ? (
                  <EmptyState
                    title="No active licenses"
                    description="Approved license offers will appear here with expiration dates and revocation controls."
                  />
                ) : (
                  data.activeLicenses.map((lic) => (
                    <div
                      key={lic.id}
                      className="flex items-center justify-between gap-3 rounded-md border border-border bg-obsidian/60 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-offwhite">
                          {lic.organizationName}
                        </div>
                        <div className="truncate text-[11px] text-muted">
                          {lic.datasetTitle} ·{" "}
                          {UsagePurposeLabels[lic.usagePurpose] || lic.usagePurpose}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <StatusBadge status={lic.chainStatus} />
                        <div className="mt-1 text-[10px] text-muted">
                          Until {formatDate(lic.expiresAt)}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Recent Activity</CardTitle>
                </div>
                <Link href="/passport">
                  <Button variant="ghost" size="sm">
                    Usage Passport
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {data.usageHistory.length === 0 &&
                data.recentTransactions.length === 0 ? (
                  <EmptyState
                    title="No activity yet"
                    description="Every compute run and payout involving your vault will be logged here."
                  />
                ) : (
                  <>
                    {data.usageHistory.slice(0, 3).map((job) => (
                      <div
                        key={job.id}
                        className="flex items-center justify-between gap-3 rounded-md border border-border bg-obsidian/60 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs font-semibold text-offwhite">
                            <Activity className="h-3.5 w-3.5 text-lime-electric shrink-0" />
                            <span className="truncate">{job.title}</span>
                          </div>
                          <div className="text-[11px] text-muted">
                            {job.organizationName} · {job.analysisType}
                          </div>
                        </div>
                        <span className="text-[11px] text-muted shrink-0">
                          {formatDate(job.completedAt)}
                        </span>
                      </div>
                    ))}
                    {data.recentTransactions.slice(0, 3).map((tx) => (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between gap-3 rounded-md border border-border bg-obsidian/60 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-offwhite">
                            Payout · {tx.datasetTitle}
                          </div>
                          <div className="text-[11px] text-muted">
                            Share {tx.sharePct}% · {formatDate(tx.createdAt)}
                          </div>
                        </div>
                        <span className="font-mono text-xs font-semibold text-lime-electric tabular-nums">
                          +{formatUsd(tx.amountUsd)}
                        </span>
                      </div>
                    ))}
                  </>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Data Vault Category Snapshot */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Vault Portfolio</CardTitle>
              </div>
              <Link href="/vault">
                <Button variant="secondary" size="sm">
                  Open Vault
                </Button>
              </Link>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {Object.entries(data.categoryBreakdown).map(([cat, stats]) => (
                  <div
                    key={cat}
                    className="rounded-md border border-border bg-obsidian/70 p-3.5"
                  >
                    <div className="text-[11px] font-medium text-muted">
                      {DataCategoryLabels[cat as DataCategory] || cat}
                    </div>
                    <div className="mt-2 text-lg font-semibold text-offwhite tabular-nums">
                      {stats.count}{" "}
                      <span className="text-xs font-normal text-muted">
                        asset{stats.count === 1 ? "" : "s"}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-muted">
                      <span>{formatNumber(stats.records)} rows</span>
                      <span className="font-mono text-lime-electric">
                        ~{formatUsd(stats.valueUsd)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </AppShell>
  );
}
