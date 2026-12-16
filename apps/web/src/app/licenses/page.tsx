"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  AlertTriangle,
  Check,
  ExternalLink,
  FileCheck2,
  Link2,
  ShieldAlert,
  X,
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
  Input,
  StatusBadge,
} from "@/components/ui/primitives";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useStellarWallet } from "@/lib/stellar-wallet";
import { formatDate, formatDateTime, formatUsd, shortHash } from "@/lib/utils";

interface LicenseItem {
  id: string;
  licenseHash: string;
  datasetId: string;
  datasetTitle: string;
  category: DataCategory;
  usagePurpose: UsagePurpose;
  paymentAmountUsd: number;
  status: string;
  startsAt: string | null;
  expiresAt: string;
  revokedAt: string | null;
  revocationReason: string | null;
  stellarTxHash: string | null;
  chainStatus: string;
  organizationName: string;
  organizationVerified: boolean;
  ownerDisplayName: string;
  ownerPseudonymousId: string;
  consentHistory: Array<{
    id: string;
    action: string;
    purpose: string;
    consentHash: string;
    notes: string | null;
    createdAt: string;
  }>;
  createdAt: string;
}

export default function ConsentLicensesPage() {
  const { user } = useAuth();
  const { connectedAddress, connectWallet, signTransactionXdr } =
    useStellarWallet();
  const [licenses, setLicenses] = useState<LicenseItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);
  const [revokeTarget, setRevokeTarget] = useState<LicenseItem | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadLicenses = useCallback(async () => {
    try {
      setLoading(true);
      const qs = statusFilter !== "ALL" ? `?status=${statusFilter}` : "";
      const res = await apiRequest<{ licenses: LicenseItem[] }>(
        `/api/licenses${qs}`
      );
      setLicenses(res.licenses);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load licenses");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadLicenses();
  }, [loadLicenses]);

  const handleDecision = async (id: string, action: "approve" | "reject") => {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/licenses/${id}/${action}`, {
        method: "POST",
        body: JSON.stringify(
          action === "reject" ? { reason: "Declined by data owner" } : {}
        ),
      });
      setNotice(
        action === "approve"
          ? "Consent granted and license activated. Verifiable consent hash recorded."
          : "License request declined."
      );
      await loadLicenses();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  };

  const handleRevoke = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revokeTarget) return;
    setBusyId(revokeTarget.id);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ revocationSemanticsNotice: string }>(
        `/api/licenses/${revokeTarget.id}/revoke`,
        {
          method: "POST",
          body: JSON.stringify({ reason: revokeReason }),
        }
      );
      setNotice(res.revocationSemanticsNotice);
      setRevokeTarget(null);
      setRevokeReason("");
      await loadLicenses();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Revocation failed");
    } finally {
      setBusyId(null);
    }
  };

  const handleAnchorOnStellar = async (lic: LicenseItem) => {
    setBusyId(lic.id);
    setError(null);
    setNotice(null);
    try {
      let pubKey = connectedAddress;
      if (!pubKey) {
        pubKey = await connectWallet();
      }
      if (!pubKey) {
        setError(
          "Stellar wallet connection is required to sign a real Testnet transaction. OVRO never simulates blockchain transactions."
        );
        return;
      }

      const prep = await apiRequest<{
        prepared: {
          mode: string;
          xdr: string;
          networkPassphrase: string;
          configurationNotice?: string;
        };
      }>("/api/stellar/prepare-anchor", {
        method: "POST",
        body: JSON.stringify({
          licenseId: lic.id,
          sourcePublicKey: pubKey,
          action: lic.status === "REVOKED" ? "REVOKE_LICENSE" : "REGISTER_LICENSE",
        }),
      });

      const signedXdr = await signTransactionXdr(
        prep.prepared.xdr,
        prep.prepared.networkPassphrase
      );

      const submitted = await apiRequest<{
        submission: { hash: string; ledger: number; explorerUrl: string };
      }>("/api/stellar/submit-anchor", {
        method: "POST",
        body: JSON.stringify({
          signedXdr,
          licenseId: lic.id,
        }),
      });

      setNotice(
        `Anchored on Stellar Testnet (ledger #${submitted.submission.ledger}). Tx: ${submitted.submission.hash}`
      );
      await loadLicenses();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Stellar Testnet anchoring failed. Ensure your Testnet wallet is funded via Friendbot."
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppShell title="Consent & Licenses">
      {/* Honest Revocation Semantics Notice */}
      <div className="flex items-start gap-3 rounded-lg border border-border bg-graphite px-4 py-3 text-xs text-muted">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-lime-electric" />
        <div>
          <span className="font-semibold text-offwhite">
            Revocation Policy Guarantee:
          </span>{" "}
          Revoking a license immediately blocks all subsequent Consent-to-Compute
          jobs and future authorized access. Revocation prevents future
          processing but cannot retroactively erase previously delivered
          aggregated outputs or externally copied data.
        </div>
      </div>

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

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {["ALL", "ACTIVE", "PENDING", "REVOKED", "REJECTED", "EXPIRED"].map(
          (st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                statusFilter === st
                  ? "border-lime-electric/50 bg-lime-electric/12 text-lime-electric"
                  : "border-border bg-graphite text-muted hover:text-offwhite"
              }`}
            >
              {st}
            </button>
          )
        )}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-36 animate-pulse rounded-lg border border-border bg-graphite"
            />
          ))}
        </div>
      ) : licenses.length === 0 ? (
        <EmptyState
          title="No licenses match this filter"
          description="Approved, pending, and revoked data licenses will appear here with full consent audit records."
          icon={<FileCheck2 className="h-6 w-6" />}
        />
      ) : (
        <div className="space-y-4">
          {licenses.map((lic) => (
            <Card key={lic.id}>
              <CardHeader>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={lic.status} />
                    <Badge variant="neutral">
                      {DataCategoryLabels[lic.category]}
                    </Badge>
                    <Badge variant="muted">
                      {UsagePurposeLabels[lic.usagePurpose] || lic.usagePurpose}
                    </Badge>
                    <StatusBadge status={lic.chainStatus} />
                  </div>
                  <CardTitle className="mt-2 text-base">
                    {lic.datasetTitle}
                  </CardTitle>
                  <CardDescription>
                    Requesting Org:{" "}
                    <span className="text-offwhite">{lic.organizationName}</span>{" "}
                    · Owner:{" "}
                    <span className="text-offwhite">{lic.ownerDisplayName}</span>
                  </CardDescription>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono text-base font-semibold text-lime-electric tabular-nums">
                    {formatUsd(lic.paymentAmountUsd)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-muted">
                    {lic.startsAt
                      ? `${formatDate(lic.startsAt)} → ${formatDate(lic.expiresAt)}`
                      : `Expires ${formatDate(lic.expiresAt)}`}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-3">
                <div className="grid gap-2 rounded-md border border-border bg-obsidian/70 p-3 font-mono text-[11px] sm:grid-cols-2">
                  <div>
                    <span className="text-muted">License SHA-256: </span>
                    <span className="text-offwhite">
                      {shortHash(lic.licenseHash, 14, 8)}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted">On-Chain Anchor: </span>
                    {lic.stellarTxHash ? (
                      <a
                        href={`https://stellar.expert/explorer/testnet/tx/${lic.stellarTxHash}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-lime-electric hover:underline"
                      >
                        {shortHash(lic.stellarTxHash, 10, 6)}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="text-muted">Not yet anchored on Stellar</span>
                    )}
                  </div>
                </div>

                {lic.revokedAt && (
                  <div className="rounded-md border border-danger/35 bg-danger/10 px-3 py-2 text-xs text-danger">
                    Revoked on {formatDateTime(lic.revokedAt)} —{" "}
                    {lic.revocationReason || "No reason provided"}
                  </div>
                )}

                {lic.consentHistory.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-muted">
                      Verifiable Consent Ledger
                    </div>
                    {lic.consentHistory.map((c) => (
                      <div
                        key={c.id}
                        className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted"
                      >
                        <span>
                          <strong className="text-offwhite">{c.action}</strong> ·{" "}
                          {c.notes || c.purpose}
                        </span>
                        <span className="font-mono text-[10px]">
                          {shortHash(c.consentHash, 8, 6)} ·{" "}
                          {formatDateTime(c.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
                  {user?.role === "INDIVIDUAL" && lic.status === "PENDING" && (
                    <>
                      <Button
                        size="sm"
                        disabled={busyId === lic.id}
                        onClick={() => handleDecision(lic.id, "approve")}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Approve Consent
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busyId === lic.id}
                        onClick={() => handleDecision(lic.id, "reject")}
                      >
                        <X className="h-3.5 w-3.5" />
                        Reject
                      </Button>
                    </>
                  )}

                  {(user?.role === "INDIVIDUAL" || user?.role === "ADMIN") &&
                    lic.status === "ACTIVE" && (
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={busyId === lic.id}
                        onClick={() => setRevokeTarget(lic)}
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Revoke Future Access
                      </Button>
                    )}

                  {!lic.stellarTxHash &&
                    (lic.status === "ACTIVE" || lic.status === "REVOKED") && (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busyId === lic.id}
                        onClick={() => handleAnchorOnStellar(lic)}
                      >
                        <Link2 className="h-3.5 w-3.5 text-lime-electric" />
                        {busyId === lic.id
                          ? "Awaiting Wallet…"
                          : "Anchor on Stellar Testnet"}
                      </Button>
                    )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Revoke Modal */}
      {revokeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <Card className="w-full max-w-lg border-danger/40">
            <CardHeader>
              <div>
                <CardTitle className="text-danger">
                  Revoke Future License Access
                </CardTitle>
                <CardDescription>
                  {revokeTarget.organizationName} · {revokeTarget.datasetTitle}
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleRevoke} className="space-y-4">
                <div className="rounded-md border border-border bg-obsidian p-3 text-xs text-muted">
                  This action immediately prevents{" "}
                  <strong className="text-offwhite">
                    {revokeTarget.organizationName}
                  </strong>{" "}
                  from including this dataset in any future Consent-to-Compute
                  execution. Previously delivered aggregate results cannot be
                  retroactively erased.
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-muted">
                    Revocation Reason (Recorded in Audit &amp; Consent Log)
                  </label>
                  <Input
                    required
                    minLength={3}
                    value={revokeReason}
                    onChange={(e) => setRevokeReason(e.target.value)}
                    placeholder="e.g. No longer participating in this research cohort"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setRevokeTarget(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="danger"
                    disabled={busyId === revokeTarget.id}
                  >
                    Confirm Revocation
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
