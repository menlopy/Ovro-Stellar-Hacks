"use client";

import React, { useEffect, useState } from "react";
import {
  Cpu,
  Download,
  ExternalLink,
  Fingerprint,
  ShieldCheck,
} from "lucide-react";
import {
  DataCategoryLabels,
  UsagePurposeLabels,
  type DataCategory,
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
  StatCard,
  StatusBadge,
} from "@/components/ui/primitives";
import { apiRequest, getApiBaseUrl, getStoredToken } from "@/lib/api";
import { formatDate, formatDateTime, formatUsd, shortHash } from "@/lib/utils";

interface PassportResponse {
  summary: {
    passportHolderPseudonymousId: string | null;
    totalLicensesIssued: number;
    activeLicenses: number;
    revokedLicenses: number;
    uniqueOrganizationsAuthorized: number;
    totalAnalysesExecuted: number;
    totalEarningsUsd: number;
    generatedAt: string;
    complianceNotice: string;
  };
  entries: Array<{
    licenseId: string;
    licenseHash: string;
    status: string;
    organization: {
      id: string;
      name: string;
      domain: string | null;
      kybVerified: boolean;
    };
    dataset: {
      id: string;
      title: string;
      category: DataCategory;
      recordCount: number;
    };
    usagePurpose: UsagePurpose;
    accessWindow: {
      startsAt: string | null;
      expiresAt: string;
      revokedAt: string | null;
      revocationReason: string | null;
    };
    offeredPaymentUsd: number;
    totalReceivedUsd: number;
    analysesPerformed: Array<{
      jobId: string;
      title: string;
      analysisType: string;
      usagePurpose: UsagePurpose;
      status: string;
      executedAt: string;
    }>;
    payouts: Array<{
      payoutId: string;
      amountUsd: number;
      sharePct: number;
      status: string;
      settlementAsset: string;
      stellarTxHash: string | null;
      createdAt: string;
    }>;
    blockchain: {
      chainStatus: string;
      stellarTxHash: string | null;
      explorerUrl: string | null;
    };
    createdAt: string;
  }>;
}

export default function DataUsagePassportPage() {
  const [passport, setPassport] = useState<PassportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<PassportResponse>("/api/passport")
      .then(setPassport)
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Failed to load passport")
      )
      .finally(() => setLoading(false));
  }, []);

  const handleDownloadJson = () => {
    if (!passport) return;
    const blob = new Blob([JSON.stringify(passport, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ovro-data-usage-passport.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadCsv = async () => {
    try {
      const token = getStoredToken();
      const res = await fetch(`${getApiBaseUrl()}/api/passport?format=csv`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      const csvText = await res.text();
      const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "ovro-data-usage-passport.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("Failed to export CSV");
    }
  };

  return (
    <AppShell
      title="Usage Passport"
      actions={
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={handleDownloadCsv}>
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button size="sm" onClick={handleDownloadJson}>
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </Button>
        </div>
      }
    >
      {error && (
        <div className="rounded-md border border-danger/40 bg-danger/10 px-4 py-3 text-xs text-danger">
          {error}
        </div>
      )}

      {loading || !passport ? (
        <div className="h-52 animate-pulse rounded-lg border border-border bg-graphite" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Total Earned"
              value={formatUsd(passport.summary.totalEarningsUsd)}
              sublabel="Verified across all licenses"
              accent
            />
            <StatCard
              label="Authorized Analyses"
              value={passport.summary.totalAnalysesExecuted}
              sublabel="Privacy-preserving compute runs"
            />
            <StatCard
              label="Licenses Recorded"
              value={passport.summary.totalLicensesIssued}
              sublabel={`${passport.summary.activeLicenses} active · ${passport.summary.revokedLicenses} revoked`}
            />
            <StatCard
              label="Authorized Organizations"
              value={passport.summary.uniqueOrganizationsAuthorized}
              sublabel={`PID: ${shortHash(
                passport.summary.passportHolderPseudonymousId,
                8,
                5
              )}`}
            />
          </div>

          {/* GDPR / KVKK Compliance Notice */}
          <div className="flex items-start gap-3 rounded-lg border border-border bg-graphite px-4 py-3 text-xs text-muted">
            <Fingerprint className="mt-0.5 h-4 w-4 shrink-0 text-lime-electric" />
            <span>{passport.summary.complianceNotice}</span>
          </div>

          {passport.entries.length === 0 ? (
            <EmptyState
              title="Your Data Usage Passport is empty"
              description="Once organizations request and license your encrypted datasets, every authorization, analysis, and payment is permanently documented here."
              icon={<Fingerprint className="h-6 w-6" />}
            />
          ) : (
            <div className="space-y-4">
              {passport.entries.map((entry) => (
                <Card key={entry.licenseId}>
                  <CardHeader>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={entry.status} />
                        <Badge variant="neutral">
                          {DataCategoryLabels[entry.dataset.category]}
                        </Badge>
                        <Badge variant="muted">
                          {UsagePurposeLabels[entry.usagePurpose] ||
                            entry.usagePurpose}
                        </Badge>
                        {entry.organization.kybVerified && (
                          <Badge variant="lime">
                            <ShieldCheck className="h-3 w-3" />
                            KYB Verified
                          </Badge>
                        )}
                      </div>
                      <CardTitle className="mt-2 text-base">
                        {entry.organization.name} → {entry.dataset.title}
                      </CardTitle>
                      <CardDescription>
                        Access window:{" "}
                        {entry.accessWindow.startsAt
                          ? `${formatDate(entry.accessWindow.startsAt)} to ${formatDate(
                              entry.accessWindow.expiresAt
                            )}`
                          : `Requested · Expires ${formatDate(
                              entry.accessWindow.expiresAt
                            )}`}
                        {entry.accessWindow.revokedAt &&
                          ` · Revoked ${formatDateTime(entry.accessWindow.revokedAt)}`}
                      </CardDescription>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-base font-semibold text-lime-electric tabular-nums">
                        {formatUsd(entry.totalReceivedUsd)}
                      </div>
                      <div className="text-[11px] text-muted">
                        Received (Offer {formatUsd(entry.offeredPaymentUsd)})
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    <div className="grid gap-2 rounded-md border border-border bg-obsidian/70 p-3 font-mono text-[11px] sm:grid-cols-2">
                      <div>
                        <span className="text-muted">License Reference: </span>
                        <span className="text-offwhite">
                          {shortHash(entry.licenseHash, 14, 8)}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted">Stellar Proof: </span>
                        {entry.blockchain.explorerUrl ? (
                          <a
                            href={entry.blockchain.explorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-lime-electric hover:underline"
                          >
                            {shortHash(entry.blockchain.stellarTxHash, 10, 6)}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-muted">
                            {entry.blockchain.chainStatus}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Analyses Performed */}
                    <div>
                      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                        <Cpu className="h-3.5 w-3.5 text-lime-electric" />
                        Analyses Performed ({entry.analysesPerformed.length})
                      </div>
                      {entry.analysesPerformed.length === 0 ? (
                        <p className="text-xs text-muted">
                          No isolated compute jobs have executed under this license yet.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {entry.analysesPerformed.map((job) => (
                            <div
                              key={job.jobId}
                              className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-obsidian/50 px-3 py-2 text-xs"
                            >
                              <div>
                                <span className="font-medium text-offwhite">
                                  {job.title}
                                </span>
                                <span className="ml-2 font-mono text-[11px] text-muted">
                                  ({job.analysisType})
                                </span>
                              </div>
                              <span className="text-[11px] text-muted">
                                {formatDateTime(job.executedAt)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </AppShell>
  );
}
