"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  CheckCircle2,
  Cpu,
  ExternalLink,
  Link2,
  Lock,
  Play,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import {
  AnalysisTypes,
  AnalysisTypeLabels,
  UsagePurposes,
  UsagePurposeLabels,
  type AnalysisType,
  type UsagePurpose,
} from "@ovro/shared";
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
  Input,
  Select,
  StatusBadge,
} from "@/components/ui/primitives";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useStellarWallet } from "@/lib/stellar-wallet";
import { formatDateTime, formatUsd, shortHash } from "@/lib/utils";

interface ComputeJobItem {
  id: string;
  title: string;
  organizationName: string;
  analysisType: AnalysisType;
  usagePurpose: UsagePurpose;
  privacyConfig: {
    minKAnonymity: number;
    epsilon: number;
    targetMetric?: string;
    groupByField?: string;
  };
  status: string;
  authorizedLicenseIds: string[];
  rejectedLicenses: Array<{ licenseId: string; reason: string }>;
  aggregatedResult: Record<string, any> | null;
  privacyReport: Record<string, any> | null;
  jobHash: string | null;
  resultSha256: string | null;
  privacyParamsHash: string | null;
  stellarTxHash: string | null;
  chainStatus: string;
  errorMessage: string | null;
  workerDurationMs: number | null;
  createdAt: string;
  completedAt: string | null;
}

interface SelectableLicense {
  id: string;
  datasetTitle: string;
  category: string;
  usagePurpose: UsagePurpose;
  status: string;
  ownerDisplayName: string;
  expiresAt: string;
}

export default function PrivacyComputePage() {
  const { user } = useAuth();
  const { connectedAddress, connectWallet, signTransactionXdr } =
    useStellarWallet();
  const [jobs, setJobs] = useState<ComputeJobItem[]>([]);
  const [guarantees, setGuarantees] = useState<{
    implemented: string[];
    futureProductionEnhancements: string[];
  } | null>(null);
  const [licenses, setLicenses] = useState<SelectableLicense[]>([]);
  const [selectedLicenseIds, setSelectedLicenseIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [attestingId, setAttestingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Job runner form
  const [title, setTitle] = useState("Resting Heart Rate & Sleep Recovery Aggregate");
  const [analysisType, setAnalysisType] = useState<AnalysisType>("SUMMARY_STATS");
  const [usagePurpose, setUsagePurpose] = useState<UsagePurpose>("PUBLIC_HEALTH_STUDY");
  const [targetMetric, setTargetMetric] = useState("sleep_hours");
  const [groupByField, setGroupByField] = useState("primary_activity");
  const [minK, setMinK] = useState(5);
  const [epsilon, setEpsilon] = useState(1.5);
  const [grossBudgetUsd, setGrossBudgetUsd] = useState(180);

  const canRunJobs = user?.role === "ORGANIZATION" || user?.role === "ADMIN";

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [jobsRes, licRes] = await Promise.all([
        apiRequest<{
          jobs: ComputeJobItem[];
          architectureGuarantees: {
            implemented: string[];
            futureProductionEnhancements: string[];
          };
        }>("/api/compute"),
        apiRequest<{ licenses: SelectableLicense[] }>("/api/licenses"),
      ]);
      setJobs(jobsRes.jobs);
      setGuarantees(jobsRes.architectureGuarantees);
      setLicenses(licRes.licenses);
      const activeIds = licRes.licenses
        .filter((l) => l.status === "ACTIVE")
        .map((l) => l.id);
      setSelectedLicenseIds((prev) => (prev.length > 0 ? prev : activeIds));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load compute workbench");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRunJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedLicenseIds.length === 0) {
      setError("Select at least one license to run an isolated Consent-to-Compute job.");
      return;
    }
    setRunning(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{
        job: ComputeJobItem;
        distribution?: {
          breakdown: {
            contributorPoolUsd: number;
            platformCommissionUsd: number;
            entries: unknown[];
          };
        };
      }>("/api/compute/jobs", {
        method: "POST",
        body: JSON.stringify({
          title,
          licenseIds: selectedLicenseIds,
          analysisType,
          usagePurpose,
          targetMetric: targetMetric || undefined,
          groupByField: groupByField || undefined,
          minKAnonymity: minK,
          epsilon,
          grossBudgetUsd,
        }),
      });

      const distMsg = res.distribution
        ? ` Fair Revenue Engine distributed ${formatUsd(
            res.distribution.breakdown.contributorPoolUsd
          )} across ${res.distribution.breakdown.entries.length} contributors.`
        : "";
      setNotice(
        `Isolated Python compute job completed in ${res.job.workerDurationMs ?? 0}ms.${distMsg}`
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Compute job rejected or failed"
      );
      await loadData();
    } finally {
      setRunning(false);
    }
  };

  const handleAttestCompute = async (job: ComputeJobItem) => {
    setAttestingId(job.id);
    setError(null);
    setNotice(null);
    try {
      let pubKey = connectedAddress;
      if (!pubKey) {
        pubKey = await connectWallet();
      }
      if (!pubKey) {
        setError(
          "Connect a Stellar Testnet wallet to sign and commit this Compute Attestation on-chain."
        );
        return;
      }

      const prep = await apiRequest<{
        prepared: {
          mode: string;
          xdr: string;
          networkPassphrase: string;
        };
      }>("/api/stellar/prepare-attestation", {
        method: "POST",
        body: JSON.stringify({
          computeJobId: job.id,
          sourcePublicKey: pubKey,
        }),
      });

      const signedXdr = await signTransactionXdr(
        prep.prepared.xdr,
        prep.prepared.networkPassphrase
      );

      const submitted = await apiRequest<{
        submission: { hash: string; ledger: number; mode: string };
      }>("/api/stellar/submit-anchor", {
        method: "POST",
        body: JSON.stringify({
          signedXdr,
          computeJobId: job.id,
        }),
      });

      setNotice(
        `Compute Attestation anchored on Stellar Testnet (${submitted.submission.mode}, ledger #${submitted.submission.ledger}). Tx: ${submitted.submission.hash}`
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Compute attestation failed on Stellar Testnet"
      );
    } finally {
      setAttestingId(null);
    }
  };

  return (
    <AppShell title="Privacy Compute">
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

      {/* Organization Compute Runner */}
      {canRunJobs && (
        <Card className="border-lime-electric/30">
          <CardHeader>
            <div>
              <CardTitle>Execute Isolated Consent-to-Compute Job</CardTitle>
              <CardDescription>
                Every selected license is checked for ACTIVE status, non-revocation, non-expiration, and exact purpose match before ephemeral decryption
              </CardDescription>
            </div>
            <Badge variant="lime">
              <Lock className="h-3 w-3" />
              PYTHON WORKER SANDBOX
            </Badge>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleRunJob} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs text-muted">
                    Analysis Job Title
                  </label>
                  <Input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-muted">
                    Analysis Method
                  </label>
                  <Select
                    value={analysisType}
                    onChange={(e) =>
                      setAnalysisType(e.target.value as AnalysisType)
                    }
                  >
                    {AnalysisTypes.map((t) => (
                      <option key={t} value={t}>
                        {AnalysisTypeLabels[t]}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-muted">
                    Declared Purpose (Must Match License)
                  </label>
                  <Select
                    value={usagePurpose}
                    onChange={(e) =>
                      setUsagePurpose(e.target.value as UsagePurpose)
                    }
                  >
                    {UsagePurposes.map((p) => (
                      <option key={p} value={p}>
                        {UsagePurposeLabels[p]}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-5">
                <div>
                  <label className="mb-1.5 block text-xs text-muted">
                    Target Metric
                  </label>
                  <Input
                    value={targetMetric}
                    onChange={(e) => setTargetMetric(e.target.value)}
                    placeholder="sleep_hours / steps"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-muted">
                    Group By Field
                  </label>
                  <Input
                    value={groupByField}
                    onChange={(e) => setGroupByField(e.target.value)}
                    placeholder="primary_activity"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-muted">
                    k-Anonymity Min (k)
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={50}
                    value={minK}
                    onChange={(e) => setMinK(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-muted">
                    DP Privacy Budget (ε)
                  </label>
                  <Input
                    type="number"
                    min={0.1}
                    max={10}
                    step="0.1"
                    value={epsilon}
                    onChange={(e) => setEpsilon(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-muted">
                    Gross Payout Budget ($)
                  </label>
                  <Input
                    type="number"
                    min={10}
                    step="10"
                    value={grossBudgetUsd}
                    onChange={(e) => setGrossBudgetUsd(Number(e.target.value))}
                  />
                </div>
              </div>

              {/* License Selector */}
              <div>
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="text-muted">
                    Select Licenses to Include ({selectedLicenseIds.length} selected)
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="text-lime-electric hover:underline"
                      onClick={() =>
                        setSelectedLicenseIds(
                          licenses
                            .filter((l) => l.status === "ACTIVE")
                            .map((l) => l.id)
                        )
                      }
                    >
                      Select All Active
                    </button>
                    <button
                      type="button"
                      className="text-muted hover:text-offwhite"
                      onClick={() => setSelectedLicenseIds([])}
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="grid max-h-40 gap-2 overflow-y-auto rounded-md border border-border bg-obsidian p-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {licenses.map((lic) => {
                    const checked = selectedLicenseIds.includes(lic.id);
                    return (
                      <label
                        key={lic.id}
                        className={`flex items-start gap-2 rounded border p-2 text-[11px] cursor-pointer ${
                          checked
                            ? "border-lime-electric/45 bg-lime-electric/10"
                            : "border-border bg-graphite/40"
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 accent-[#B7F34A]"
                          checked={checked}
                          onChange={(e) =>
                            setSelectedLicenseIds((prev) =>
                              e.target.checked
                                ? [...prev, lic.id]
                                : prev.filter((id) => id !== lic.id)
                            )
                          }
                        />
                        <div className="min-w-0">
                          <div className="truncate font-medium text-offwhite">
                            {lic.datasetTitle}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted">
                            <span>{lic.status}</span>
                            <span>· {lic.usagePurpose}</span>
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end">
                <Button type="submit" disabled={running}>
                  <Play className="h-3.5 w-3.5" />
                  {running
                    ? "Running Isolated Python Compute…"
                    : "Run Consent-to-Compute & Settle Revenue"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Executed Compute Jobs & Visual Aggregated Outputs */}
      <div className="space-y-4">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
          Compute Execution History &amp; Aggregated Outputs
        </h2>
        {loading ? (
          <div className="h-44 animate-pulse rounded-lg border border-border bg-graphite" />
        ) : jobs.length === 0 ? (
          <EmptyState
            title="No compute jobs recorded"
            description="Aggregated privacy-preserving analytics runs will appear here with k-anonymity and differential privacy reports."
            icon={<Cpu className="h-6 w-6" />}
          />
        ) : (
          jobs.map((job) => {
            const cohorts = job.aggregatedResult?.cohorts as
              | Array<{ group: string; mean: number; contributors: number; record_count: number }>
              | undefined;
            const bins = job.aggregatedResult?.bins as
              | Array<{ range: string; count: number; contributors: number }>
              | undefined;
            const metrics = job.aggregatedResult?.metrics as
              | Record<string, { mean: number; median: number; p25: number; p75: number }>
              | undefined;

            return (
              <Card key={job.id}>
                <CardHeader>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={job.status} />
                      <Badge variant="neutral">{job.analysisType}</Badge>
                      <Badge variant="muted">
                        {UsagePurposeLabels[job.usagePurpose] || job.usagePurpose}
                      </Badge>
                    </div>
                    <CardTitle className="mt-2 text-base">{job.title}</CardTitle>
                    <CardDescription>
                      {job.organizationName} · {job.authorizedLicenseIds.length}{" "}
                      authorized license(s) · {formatDateTime(job.completedAt || job.createdAt)}
                      {job.workerDurationMs != null && ` · ${job.workerDurationMs}ms`}
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Privacy Guarantee Report Bar */}
                  {job.privacyReport && (
                    <div className="grid gap-2 rounded-md border border-border bg-obsidian/80 p-3 text-xs sm:grid-cols-4">
                      <div>
                        <span className="text-[10px] uppercase text-muted">
                          k-Anonymity Gate
                        </span>
                        <div className="mt-0.5 font-mono font-semibold text-lime-electric">
                          {job.privacyReport.k_anonymity_satisfied ? "PASSED" : "SUPPRESSED"}{" "}
                          ({job.privacyReport.unique_contributors} / k=
                          {job.privacyReport.k_anonymity_threshold})
                        </div>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-muted">
                          Differential Privacy
                        </span>
                        <div className="mt-0.5 font-mono text-offwhite">
                          ε = {job.privacyReport.epsilon_budget_spent} (Laplace)
                        </div>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-muted">
                          Suppressed Cells
                        </span>
                        <div className="mt-0.5 font-mono text-offwhite">
                          {job.privacyReport.suppressed_cohorts_count ?? 0}
                        </div>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-muted">
                          Raw Personal Rows
                        </span>
                        <div className="mt-0.5 font-mono text-lime-electric">
                          0 EXPOSED
                        </div>
                      </div>
                    </div>
                  )}

                  {job.errorMessage && (
                    <div className="rounded-md border border-danger/35 bg-danger/10 p-3 text-xs text-danger">
                      {job.errorMessage}
                    </div>
                  )}

                  {job.rejectedLicenses.length > 0 && (
                    <div className="rounded-md border border-warning/35 bg-warning/10 p-3 text-xs">
                      <div className="font-semibold text-warning">
                        Blocked / Excluded Licenses ({job.rejectedLicenses.length})
                      </div>
                      <ul className="mt-1 space-y-1 text-[11px] text-offwhite/85">
                        {job.rejectedLicenses.map((r) => (
                          <li key={r.licenseId} className="font-mono">
                            {r.licenseId.slice(0, 8)}… — {r.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Summary Stats Table */}
                  {metrics && (
                    <div className="overflow-x-auto rounded-md border border-border">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-border bg-obsidian text-[11px] uppercase text-muted">
                          <tr>
                            <th className="px-3.5 py-2.5">Metric</th>
                            <th className="px-3.5 py-2.5 text-right">DP Mean</th>
                            <th className="px-3.5 py-2.5 text-right">Median</th>
                            <th className="px-3.5 py-2.5 text-right">P25</th>
                            <th className="px-3.5 py-2.5 text-right">P75</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border font-mono">
                          {Object.entries(metrics).map(([metricName, stats]) => (
                            <tr key={metricName} className="bg-graphite-subtle/50">
                              <td className="px-3.5 py-2 font-sans font-medium text-offwhite">
                                {metricName}
                              </td>
                              <td className="px-3.5 py-2 text-right text-lime-electric tabular-nums">
                                {stats.mean}
                              </td>
                              <td className="px-3.5 py-2 text-right tabular-nums">
                                {stats.median}
                              </td>
                              <td className="px-3.5 py-2 text-right text-muted tabular-nums">
                                {stats.p25}
                              </td>
                              <td className="px-3.5 py-2 text-right text-muted tabular-nums">
                                {stats.p75}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Cohort Comparison Chart */}
                  {cohorts && cohorts.length > 0 && (
                    <div className="h-52 w-full rounded-md border border-border bg-obsidian/60 p-3">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={cohorts}>
                          <CartesianGrid stroke="#2C313C" strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="group" tick={{ fill: "#949BA8", fontSize: 11 }} />
                          <YAxis tick={{ fill: "#949BA8", fontSize: 11 }} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "#111318",
                              borderColor: "#2C313C",
                              fontSize: "12px",
                            }}
                          />
                          <Bar dataKey="mean" fill="#B7F34A" radius={[4, 4, 0, 0]} maxBarSize={48} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}

                  {/* Histogram Chart */}
                  {bins && bins.length > 0 && (
                    <div className="h-52 w-full rounded-md border border-border bg-obsidian/60 p-3">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={bins}>
                          <CartesianGrid stroke="#2C313C" strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="range" tick={{ fill: "#949BA8", fontSize: 10 }} />
                          <YAxis tick={{ fill: "#949BA8", fontSize: 11 }} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "#111318",
                              borderColor: "#2C313C",
                              fontSize: "12px",
                            }}
                          />
                          <Bar dataKey="count" fill="#D9FF8F" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}

                  {/* Fallback structured JSON for suppressed / correlation / trend results */}
                  {!metrics && !cohorts && !bins && job.aggregatedResult && (
                    <pre className="max-h-56 overflow-auto rounded-md border border-border bg-obsidian p-3 font-mono text-[11px] text-offwhite/90">
                      {JSON.stringify(job.aggregatedResult, null, 2)}
                    </pre>
                  )}

                  {/* On-Chain Compute Attestation Proof Bar */}
                  {job.status === "COMPLETED" && job.resultSha256 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-obsidian/70 px-3.5 py-2.5 text-[11px]">
                      <div className="space-y-0.5 font-mono">
                        <div>
                          <span className="text-muted">Job Hash: </span>
                          <span className="text-offwhite">
                            {shortHash(job.jobHash, 12, 6)}
                          </span>
                          <span className="mx-2 text-border">|</span>
                          <span className="text-muted">Result SHA-256: </span>
                          <span className="text-lime-electric">
                            {shortHash(job.resultSha256, 12, 6)}
                          </span>
                        </div>
                        <div>
                          <span className="text-muted">Privacy Params Hash: </span>
                          <span className="text-offwhite">
                            {shortHash(job.privacyParamsHash, 12, 6)}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {job.stellarTxHash ? (
                          <a
                            href={`https://stellar.expert/explorer/testnet/tx/${job.stellarTxHash}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded border border-lime-electric/40 bg-lime-electric/10 px-2.5 py-1 font-mono text-lime-electric hover:bg-lime-electric/20"
                          >
                            Attested: {shortHash(job.stellarTxHash, 8, 6)}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : canRunJobs ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={attestingId === job.id}
                            onClick={() => handleAttestCompute(job)}
                          >
                            <Link2 className="h-3.5 w-3.5 text-lime-electric" />
                            {attestingId === job.id
                              ? "Awaiting Wallet…"
                              : "Attest Proof on Stellar"}
                          </Button>
                        ) : (
                          <StatusBadge status={job.chainStatus || "NOT_ANCHORED"} />
                        )}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      {/* Explicit Architecture Transparency: Implemented vs. Future Guarantees */}
      {guarantees && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-lime-electric" />
                  Implemented Security &amp; Privacy Guarantees
                </CardTitle>
                <CardDescription>
                  Enforced live in this OVRO Consent-to-Compute runtime
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2 text-xs text-muted">
                {guarantees.implemented.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lime-electric" />
                    <span className="text-offwhite/90">{item}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-muted" />
                  Future Production Hardening Roadmap
                </CardTitle>
                <CardDescription>
                  Distinguished clearly from currently implemented controls
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2 text-xs text-muted">
                {guarantees.futureProductionEnhancements.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-muted" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
