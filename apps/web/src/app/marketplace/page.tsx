"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  CheckCircle2,
  Filter,
  Plus,
  ShieldCheck,
  Store,
  Users,
} from "lucide-react";
import {
  DataCategories,
  DataCategoryLabels,
  UsagePurposes,
  UsagePurposeLabels,
  type DataCategory,
  type UsagePurpose,
} from "@ovro/shared";
import { AppShell } from "@/components/layout/AppShell";
import { SpotlightCard } from "@/components/react-bits/SpotlightCard";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Select,
  StatusBadge,
  Textarea,
} from "@/components/ui/primitives";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatDate, formatNumber, formatUsd } from "@/lib/utils";

interface DataPool {
  category: DataCategory;
  label: string;
  datasetsCount: number;
  contributorsCount: number;
  totalRecords: number;
  averageQualityScore: number;
  averageFreshnessScore: number;
  suggestedPerContributorUsd: number;
  availableNumericMetrics: string[];
  supportedPurposes: UsagePurpose[];
}

interface MarketplaceRequest {
  id: string;
  title: string;
  description: string;
  category: DataCategory;
  usagePurpose: UsagePurpose;
  requiredSampleSize: number;
  durationDays: number;
  budgetUsd: number;
  status: string;
  organizationName: string;
  organizationVerified: boolean;
  licensesSummary: {
    total: number;
    active: number;
    pending: number;
    rejected: number;
    revoked: number;
  };
  createdAt: string;
}

export default function DataMarketplacePage() {
  const { user } = useAuth();
  const [pools, setPools] = useState<DataPool[]>([]);
  const [requests, setRequests] = useState<MarketplaceRequest[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [minQuality, setMinQuality] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Request builder form state
  const [reqTitle, setReqTitle] = useState("");
  const [reqDesc, setReqDesc] = useState("");
  const [reqCategory, setReqCategory] = useState<DataCategory>("FITNESS");
  const [reqPurpose, setReqPurpose] = useState<UsagePurpose>("PUBLIC_HEALTH_STUDY");
  const [reqSampleSize, setReqSampleSize] = useState(6);
  const [reqDurationDays, setReqDurationDays] = useState(60);
  const [reqBudgetUsd, setReqBudgetUsd] = useState(320);
  const [reqMinQuality, setReqMinQuality] = useState(65);
  const [reqRegion, setReqRegion] = useState("Global");
  const [submitting, setSubmitting] = useState(false);

  const loadMarketplace = useCallback(async () => {
    try {
      setLoading(true);
      const qs = new URLSearchParams();
      if (categoryFilter !== "ALL") qs.set("category", categoryFilter);
      if (minQuality > 0) qs.set("minQuality", String(minQuality));

      const [poolRes, reqRes] = await Promise.all([
        apiRequest<{ pools: DataPool[] }>(`/api/marketplace/pools?${qs.toString()}`),
        apiRequest<{ requests: MarketplaceRequest[] }>("/api/marketplace/requests"),
      ]);
      setPools(poolRes.pools);
      setRequests(reqRes.requests);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load marketplace");
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, minQuality]);

  useEffect(() => {
    loadMarketplace();
  }, [loadMarketplace]);

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ dispatchedLicensesCount: number }>(
        "/api/marketplace/requests",
        {
          method: "POST",
          body: JSON.stringify({
            title: reqTitle,
            description: reqDesc,
            category: reqCategory,
            usagePurpose: reqPurpose,
            requiredSampleSize: reqSampleSize,
            durationDays: reqDurationDays,
            budgetUsd: reqBudgetUsd,
            cohortCriteria: {
              minQualityScore: reqMinQuality,
              region: reqRegion || undefined,
              minRecordsPerContributor: 20,
            },
          }),
        }
      );

      setShowRequestForm(false);
      setReqTitle("");
      setReqDesc("");
      setNotice(
        `Request submitted and matched to ${res.dispatchedLicensesCount} eligible contributor license offer(s). Contributors will now review and approve or decline.`
      );
      await loadMarketplace();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit request");
    } finally {
      setSubmitting(false);
    }
  };

  const canCreateRequest = user?.role === "ORGANIZATION" || user?.role === "ADMIN";

  return (
    <AppShell
      title="Marketplace"
      actions={
        canCreateRequest ? (
          <Button size="sm" onClick={() => setShowRequestForm((v) => !v)}>
            <Plus className="h-3.5 w-3.5" />
            {showRequestForm ? "Close" : "New Request"}
          </Button>
        ) : undefined
      }
    >
      {error && (
        <div className="rounded-md border border-danger/40 bg-danger/10 px-4 py-3 text-xs text-danger">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-md border border-lime-electric/35 bg-lime-electric/10 px-4 py-3 text-xs text-lime-electric">
          {notice}
        </div>
      )}

      {/* Organization Request Builder */}
      {showRequestForm && canCreateRequest && (
        <Card className="border-lime-electric/35">
          <CardHeader>
            <div>
              <CardTitle>Submit Purpose-Bound Data Access Request</CardTitle>
              <CardDescription>
                Specify cohort requirements, sample size, duration, and budget. Eligible vault owners receive transparent license offers.
              </CardDescription>
            </div>
            <Badge variant="lime">CONSENT-FIRST</Badge>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateRequest} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs text-muted">
                    Request Title
                  </label>
                  <Input
                    required
                    value={reqTitle}
                    onChange={(e) => setReqTitle(e.target.value)}
                    placeholder="e.g. Sleep & Recovery Biomarker Study"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-muted">
                    Data Category Pool
                  </label>
                  <Select
                    value={reqCategory}
                    onChange={(e) => setReqCategory(e.target.value as DataCategory)}
                  >
                    {DataCategories.map((c) => (
                      <option key={c} value={c}>
                        {DataCategoryLabels[c]}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs text-muted">
                  Explicit Usage Scope &amp; Justification
                </label>
                <Textarea
                  required
                  value={reqDesc}
                  onChange={(e) => setReqDesc(e.target.value)}
                  placeholder="State precisely what aggregated insights will be computed and how outputs will be used..."
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs text-muted">
                    Authorized Purpose Code
                  </label>
                  <Select
                    value={reqPurpose}
                    onChange={(e) => setReqPurpose(e.target.value as UsagePurpose)}
                  >
                    {UsagePurposes.map((p) => (
                      <option key={p} value={p}>
                        {UsagePurposeLabels[p]}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-muted">
                    Sample Size (Contributors)
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={500}
                    value={reqSampleSize}
                    onChange={(e) => setReqSampleSize(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-muted">
                    License Term (Days)
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={365}
                    value={reqDurationDays}
                    onChange={(e) => setReqDurationDays(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs text-muted">
                    Total Budget (USD / USDC)
                  </label>
                  <Input
                    type="number"
                    min={10}
                    step="10"
                    value={reqBudgetUsd}
                    onChange={(e) => setReqBudgetUsd(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-muted">
                    Min Dataset Quality (0–100)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={reqMinQuality}
                    onChange={(e) => setReqMinQuality(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-muted">
                    Target Region Cohort
                  </label>
                  <Input
                    value={reqRegion}
                    onChange={(e) => setReqRegion(e.target.value)}
                    placeholder="Global / EU-West"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowRequestForm(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? "Dispatching License Offers…" : "Submit & Match Pool"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Filter Bar */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2 text-xs font-medium text-muted">
            <Filter className="h-3.5 w-3.5 text-lime-electric" />
            <span>Filter Pools</span>
          </div>
          <Select
            className="w-56"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="ALL">All Data Categories</option>
            {DataCategories.map((c) => (
              <option key={c} value={c}>
                {DataCategoryLabels[c]}
              </option>
            ))}
          </Select>
          <div className="flex items-center gap-2 text-xs text-muted">
            <span>Min Quality:</span>
            <Input
              type="number"
              min={0}
              max={100}
              className="w-20"
              value={minQuality}
              onChange={(e) => setMinQuality(Number(e.target.value))}
            />
          </div>
        </div>
      </Card>

      {/* Data Pools Grid */}
      <div>
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">
          Available Anonymized Data Pools
        </h2>
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-52 animate-pulse rounded-lg border border-border bg-graphite"
              />
            ))}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {pools.map((pool) => (
              <SpotlightCard key={pool.category} className="flex flex-col justify-between">
                <CardHeader>
                  <div>
                    <Badge variant="lime">{pool.category}</Badge>
                    <CardTitle className="mt-2 text-base">{pool.label}</CardTitle>
                    <CardDescription>
                      {pool.contributorsCount} verified contributors ·{" "}
                      {formatNumber(pool.totalRecords)} encrypted records
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-3 gap-2 rounded-md border border-border bg-obsidian/70 p-2.5 text-center">
                    <div>
                      <div className="text-[10px] text-muted">Quality</div>
                      <div className="font-mono text-xs font-semibold text-lime-electric">
                        {pool.averageQualityScore}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-muted">Freshness</div>
                      <div className="font-mono text-xs font-semibold">
                        {pool.averageFreshnessScore}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-muted">Est. / User</div>
                      <div className="font-mono text-xs font-semibold">
                        {formatUsd(pool.suggestedPerContributorUsd)}
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 text-[10px] uppercase tracking-wider text-muted">
                      Computable Numeric Metrics
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {pool.availableNumericMetrics.slice(0, 5).map((m) => (
                        <Badge key={m} variant="muted" className="font-mono text-[10px]">
                          {m}
                        </Badge>
                      ))}
                      {pool.availableNumericMetrics.length === 0 && (
                        <span className="text-[11px] text-muted">No datasets yet</span>
                      )}
                    </div>
                  </div>

                  {canCreateRequest && (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="w-full"
                      onClick={() => {
                        setReqCategory(pool.category);
                        if (pool.supportedPurposes[0]) {
                          setReqPurpose(pool.supportedPurposes[0]);
                        }
                        setShowRequestForm(true);
                      }}
                    >
                      <Store className="h-3.5 w-3.5 text-lime-electric" />
                      Request Access to Pool
                    </Button>
                  )}
                </CardContent>
              </SpotlightCard>
            ))}
          </div>
        )}
      </div>

      {/* Active Marketplace Requests */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Marketplace Access Requests</CardTitle>
            <CardDescription>
              Transparent directory of active research and analytics requests with sample progress
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {requests.length === 0 ? (
            <EmptyState
              title="No active requests"
              description="Organizations can submit data access requests above to invite matching contributors."
            />
          ) : (
            <div className="space-y-3">
              {requests.map((r) => (
                <div
                  key={r.id}
                  className="rounded-md border border-border bg-obsidian/70 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-offwhite">
                          {r.title}
                        </span>
                        <StatusBadge status={r.status} />
                        {r.organizationVerified && (
                          <Badge variant="lime">
                            <ShieldCheck className="h-3 w-3" />
                            KYB Verified
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-muted">{r.description}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-muted">
                        <span className="text-offwhite">{r.organizationName}</span>
                        <span>· {DataCategoryLabels[r.category]}</span>
                        <span>· {UsagePurposeLabels[r.usagePurpose] || r.usagePurpose}</span>
                        <span>· {r.durationDays} days term</span>
                        <span>· Posted {formatDate(r.createdAt)}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-base font-semibold text-lime-electric tabular-nums">
                        {formatUsd(r.budgetUsd)}
                      </div>
                      <div className="mt-1 inline-flex items-center gap-1.5 text-[11px] text-muted">
                        <Users className="h-3 w-3" />
                        <span>
                          {r.licensesSummary.active} active / {r.licensesSummary.pending} pending
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </AppShell>
  );
}
