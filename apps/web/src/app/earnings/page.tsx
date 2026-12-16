"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  DollarSign,
  ExternalLink,
  Link2,
  Percent,
  Scale,
  TrendingUp,
} from "lucide-react";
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
import { useAuth } from "@/lib/auth-context";
import { useStellarWallet } from "@/lib/stellar-wallet";
import { formatDateTime, formatUsd, shortHash } from "@/lib/utils";

interface RevenueConfig {
  platformCommissionBps: number;
  qualityWeight: number;
  quantityWeight: number;
  freshnessWeight: number;
  relevanceWeight: number;
}

export default function FairRevenueEnginePage() {
  const { user } = useAuth();
  const { connectedAddress, connectWallet, signTransactionXdr } =
    useStellarWallet();
  const [ledger, setLedger] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [fundingId, setFundingId] = useState<string | null>(null);
  const [settlingId, setSettlingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadLedger = useCallback(() => {
    setLoading(true);
    apiRequest("/api/revenue/ledger")
      .then(setLedger)
      .catch((err) =>
        setError(
          err instanceof Error ? err.message : "Failed to load revenue ledger"
        )
      )
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  const handleFundSorobanEscrow = async (distId: string) => {
    setFundingId(distId);
    setError(null);
    setNotice(null);
    try {
      let pubKey = connectedAddress;
      if (!pubKey) {
        pubKey = await connectWallet();
      }
      if (!pubKey) {
        setError("Connect a Stellar Testnet wallet to fund Soroban USDC escrow.");
        return;
      }

      const prep = await apiRequest<{
        prepared: { xdr: string; networkPassphrase: string; poolIdHex: string };
      }>("/api/stellar/prepare-escrow", {
        method: "POST",
        body: JSON.stringify({
          distributionId: distId,
          sourcePublicKey: pubKey,
        }),
      });

      const signedXdr = await signTransactionXdr(
        prep.prepared.xdr,
        prep.prepared.networkPassphrase
      );

      const submitted = await apiRequest<{
        submission: { hash: string; ledger: number };
      }>("/api/stellar/submit-anchor", {
        method: "POST",
        body: JSON.stringify({
          signedXdr,
          distributionId: distId,
        }),
      });

      setNotice(
        `Soroban USDC escrow funded on Stellar Testnet (ledger #${submitted.submission.ledger}). Tx: ${submitted.submission.hash}`
      );
      loadLedger();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Soroban escrow funding failed"
      );
    } finally {
      setFundingId(null);
    }
  };

  const handleSettleSorobanRevenue = async (distId: string) => {
    setSettlingId(distId);
    setError(null);
    setNotice(null);
    try {
      let pubKey = connectedAddress;
      if (!pubKey) {
        pubKey = await connectWallet();
      }
      if (!pubKey) {
        setError(
          "Connect the protocol Admin Stellar Testnet wallet to execute settle_revenue."
        );
        return;
      }

      const prep = await apiRequest<{
        prepared: {
          xdr: string;
          networkPassphrase: string;
          recipientsCount: number;
        };
      }>("/api/stellar/prepare-settlement", {
        method: "POST",
        body: JSON.stringify({
          distributionId: distId,
          sourcePublicKey: pubKey,
        }),
      });

      const signedXdr = await signTransactionXdr(
        prep.prepared.xdr,
        prep.prepared.networkPassphrase
      );

      const submitted = await apiRequest<{
        submission: { hash: string; ledger: number };
      }>("/api/stellar/submit-anchor", {
        method: "POST",
        body: JSON.stringify({
          signedXdr,
          settlementDistributionId: distId,
        }),
      });

      setNotice(
        `Settled USDC revenue split to ${prep.prepared.recipientsCount} contributor(s) on Stellar Testnet (ledger #${submitted.submission.ledger}). Tx: ${submitted.submission.hash}`
      );
      loadLedger();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Soroban USDC revenue settlement failed"
      );
    } finally {
      setSettlingId(null);
    }
  };

  const cfg: RevenueConfig | null = ledger?.config || null;
  const commissionPct = cfg ? (cfg.platformCommissionBps / 100).toFixed(1) : "12.0";
  const contributorPct = cfg
    ? (100 - cfg.platformCommissionBps / 100).toFixed(1)
    : "88.0";

  return (
    <AppShell title="Revenue Engine">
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

      {/* Transparent Formula Banner */}
      {cfg && (
        <Card className="border-lime-electric/25">
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <Scale className="h-4 w-4 text-lime-electric" />
                Active Protocol Distribution Rules
              </CardTitle>
              <CardDescription>
                Every settlement reconciles down to the exact cent using largest-remainder allocation
              </CardDescription>
            </div>
            <Badge variant="lime" className="font-mono">
              {contributorPct}% CONTRIBUTORS · {commissionPct}% PLATFORM
            </Badge>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-4">
              {[
                { label: "Quality Score Weight", value: `${Math.round(cfg.qualityWeight * 100)}%` },
                { label: "Quantity (Log-Scaled)", value: `${Math.round(cfg.quantityWeight * 100)}%` },
                { label: "Data Freshness", value: `${Math.round(cfg.freshnessWeight * 100)}%` },
                { label: "Purpose Relevance", value: `${Math.round(cfg.relevanceWeight * 100)}%` },
              ].map((w) => (
                <div
                  key={w.label}
                  className="rounded-md border border-border bg-obsidian/80 p-3"
                >
                  <div className="text-[11px] text-muted">{w.label}</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-lime-electric tabular-nums">
                    {w.value}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {loading || !ledger ? (
        <div className="h-48 animate-pulse rounded-lg border border-border bg-graphite" />
      ) : user?.role === "INDIVIDUAL" ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard
              label="Total Earnings"
              value={formatUsd(ledger.summary.totalEarnedUsd)}
              sublabel="Cumulative contributor share"
              accent
              icon={<DollarSign className="h-4 w-4 text-lime-electric" />}
            />
            <StatCard
              label="Payout Distributions"
              value={ledger.summary.payoutCount}
              sublabel="Recorded compute settlements"
              icon={<TrendingUp className="h-4 w-4" />}
            />
            <StatCard
              label="Average Pool Share"
              value={`${ledger.summary.averageSharePct}%`}
              sublabel="Weighted by your dataset metrics"
              icon={<Percent className="h-4 w-4" />}
            />
          </div>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Individual Earnings &amp; Weight Breakdown</CardTitle>
                <CardDescription>
                  Audit every factor that determined your share of each revenue pool
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {ledger.payouts.length === 0 ? (
                <EmptyState
                  title="No earnings recorded yet"
                  description="When organizations execute authorized analyses on your datasets, your exact share breakdown will appear here."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border text-[11px] uppercase text-muted">
                      <tr>
                        <th className="pb-2.5 pr-4">Analysis / Organization</th>
                        <th className="pb-2.5 pr-4">Dataset</th>
                        <th className="pb-2.5 pr-4 text-right">Factors (Q / Qty / F / R)</th>
                        <th className="pb-2.5 pr-4 text-right">Share</th>
                        <th className="pb-2.5 pr-4 text-right">Payout</th>
                        <th className="pb-2.5 text-right">Settlement</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {ledger.payouts.map((p: any) => (
                        <tr key={p.id}>
                          <td className="py-3 pr-4">
                            <div className="font-medium text-offwhite">
                              {p.computeJobTitle}
                            </div>
                            <div className="text-[11px] text-muted">
                              {p.organizationName} · {formatDateTime(p.createdAt)}
                            </div>
                          </td>
                          <td className="py-3 pr-4 text-offwhite/90">
                            {p.datasetTitle}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono text-[11px] text-muted tabular-nums">
                            {(p.qualityFactor * 100).toFixed(0)} /{" "}
                            {(p.quantityFactor * 100).toFixed(0)} /{" "}
                            {(p.freshnessFactor * 100).toFixed(0)} /{" "}
                            {(p.relevanceFactor * 100).toFixed(0)}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono tabular-nums">
                            {p.sharePct}%
                          </td>
                          <td className="py-3 pr-4 text-right font-mono font-semibold text-lime-electric tabular-nums">
                            {formatUsd(p.amountUsd)}
                          </td>
                          <td className="py-3 text-right">
                            <StatusBadge status={p.distributionChainStatus} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard
              label="Gross Settlement Volume"
              value={formatUsd(ledger.summary.totalGrossUsd)}
              sublabel={`${ledger.summary.distributionsCount} recorded distributions`}
              accent
            />
            <StatCard
              label="Distributed to Contributors"
              value={formatUsd(ledger.summary.totalContributorPoolUsd)}
              sublabel="Net contributor payout pools"
            />
            <StatCard
              label="Platform Commission"
              value={formatUsd(ledger.summary.totalCommissionUsd)}
              sublabel={`At ${commissionPct}% protocol rate`}
            />
          </div>

          <div className="space-y-4">
            {ledger.distributions.map((dist: any) => (
              <Card key={dist.id}>
                <CardHeader>
                  <div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={dist.chainStatus} />
                      <Badge variant="muted" className="font-mono">
                        {dist.settlementAsset}
                      </Badge>
                    </div>
                    <CardTitle className="mt-2">{dist.computeJobTitle}</CardTitle>
                    <CardDescription>
                      {dist.organizationName} · {dist.recipientsCount} contributors ·{" "}
                      {formatDateTime(dist.createdAt)}
                    </CardDescription>
                  </div>
                  <div className="text-right font-mono tabular-nums space-y-1.5">
                    <div className="text-base font-semibold text-lime-electric">
                      {formatUsd(dist.grossAmountUsd)}
                    </div>
                    <div className="text-[11px] text-muted">
                      Pool {formatUsd(dist.contributorPoolUsd)} · Fee{" "}
                      {formatUsd(dist.platformCommissionUsd)}
                    </div>
                    {dist.stellarTxHash ? (
                      <div className="flex flex-col items-end gap-1.5">
                        <a
                          href={`https://stellar.expert/explorer/testnet/tx/${dist.stellarTxHash}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-lime-electric hover:underline"
                        >
                          {dist.chainStatus === "SETTLED_STELLAR"
                            ? "Settled Tx: "
                            : "Escrow Tx: "}
                          {shortHash(dist.stellarTxHash, 8, 6)}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        {user?.role === "ADMIN" &&
                          dist.chainStatus !== "SETTLED_STELLAR" && (
                            <Button
                              size="sm"
                              disabled={settlingId === dist.id}
                              onClick={() => handleSettleSorobanRevenue(dist.id)}
                            >
                              <Link2 className="h-3 w-3" />
                              {settlingId === dist.id
                                ? "Settling…"
                                : "Settle USDC Split (Admin)"}
                            </Button>
                          )}
                      </div>
                    ) : (
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={fundingId === dist.id}
                          onClick={() => handleFundSorobanEscrow(dist.id)}
                        >
                          <Link2 className="h-3 w-3 text-lime-electric" />
                          {fundingId === dist.id
                            ? "Awaiting Wallet…"
                            : "Fund USDC Escrow"}
                        </Button>
                        {user?.role === "ADMIN" && (
                          <Button
                            size="sm"
                            disabled={settlingId === dist.id}
                            onClick={() => handleSettleSorobanRevenue(dist.id)}
                          >
                            {settlingId === dist.id
                              ? "Settling…"
                              : "Settle Revenue"}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto rounded-md border border-border">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border bg-obsidian text-[10px] uppercase text-muted">
                        <tr>
                          <th className="px-3 py-2">Pseudonymous Contributor</th>
                          <th className="px-3 py-2">Dataset</th>
                          <th className="px-3 py-2 text-right">Weight Score</th>
                          <th className="px-3 py-2 text-right">Share</th>
                          <th className="px-3 py-2 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border font-mono text-[11px]">
                        {dist.entries.map((e: any) => (
                          <tr key={e.id}>
                            <td className="px-3 py-2 text-offwhite">
                              {shortHash(e.recipientPseudonymousId, 12, 6)}
                            </td>
                            <td className="px-3 py-2 font-sans text-muted">
                              {e.datasetTitle}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {e.weightScore.toFixed(4)}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {e.sharePct}%
                            </td>
                            <td className="px-3 py-2 text-right text-lime-electric tabular-nums">
                              {formatUsd(e.amountUsd)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}
    </AppShell>
  );
}
