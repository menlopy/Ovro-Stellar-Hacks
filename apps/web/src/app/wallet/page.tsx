"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Code2,
  ExternalLink,
  Link2,
  RefreshCw,
  Search,
  ShieldCheck,
  Terminal,
  Unlink,
  Wallet,
} from "lucide-react";
import { UsagePurposes } from "@ovro/shared";
import { AppShell } from "@/components/layout/AppShell";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Select,
  StatusBadge,
} from "@/components/ui/primitives";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useStellarWallet } from "@/lib/stellar-wallet";
import { shortHash } from "@/lib/utils";

interface StellarStatusResponse {
  stellar: {
    network: string;
    networkPassphrase: string;
    horizonUrl: string;
    sorobanRpcUrl: string;
    sorobanContractId: string | null;
    usdcIssuer: string | null;
    usdcSacId: string | null;
    treasuryPublicKey: string | null;
    horizonConfigured: boolean;
    sorobanContractConfigured: boolean;
    usdcConfigured: boolean;
    missingConfiguration: string[];
    capabilities: {
      realTestnetMemoAnchoring: boolean;
      sorobanContractExecution: boolean;
      usdcTestnetSettlement: boolean;
      computeAttestationOnChain: boolean;
    };
    contractSpec?: {
      crateName: string;
      entrypoints: string[];
      eventTopics: Array<{ topic: string; description: string }>;
    };
  };
  privacyGuarantee: string;
}

interface AccountInspection {
  existsOnTestnet: boolean;
  publicKey: string;
  sequence: string | null;
  balances: Array<{ asset: string; balance: string; issuer: string | null }>;
  hasUsdcTrustline: boolean;
  friendbotUrl?: string;
}

export default function StellarWalletPage() {
  const { user, updateWalletAddress } = useAuth();
  const {
    connectedAddress,
    walletName,
    connecting,
    error: walletError,
    connectWallet,
    disconnectWallet,
  } = useStellarWallet();

  const [status, setStatus] = useState<StellarStatusResponse | null>(null);
  const [accountInfo, setAccountInfo] = useState<AccountInspection | null>(null);
  const [manualKey, setManualKey] = useState("");
  const [verifyHash, setVerifyHash] = useState("");
  const [verifyResult, setVerifyResult] = useState<any>(null);
  const [sorobanMethod, setSorobanMethod] = useState<
    | "get_license"
    | "is_license_authorized"
    | "get_compute_attestation"
    | "get_settlement"
  >("get_license");
  const [sorobanHashInput, setSorobanHashInput] = useState("");
  const [sorobanPurpose, setSorobanPurpose] = useState("PUBLIC_HEALTH_STUDY");
  const [sorobanReadResult, setSorobanReadResult] = useState<any>(null);
  const [queryingSoroban, setQueryingSoroban] = useState(false);
  const [loadingAccount, setLoadingAccount] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const res = await apiRequest<StellarStatusResponse>("/api/stellar/status");
      setStatus(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Stellar config");
    }
  }, []);

  const inspectAccount = useCallback(async (pubKey: string) => {
    setLoadingAccount(true);
    setError(null);
    try {
      const res = await apiRequest<{ account: AccountInspection }>(
        `/api/stellar/account/${encodeURIComponent(pubKey)}`
      );
      setAccountInfo(res.account);
    } catch (err) {
      setAccountInfo(null);
      setError(err instanceof Error ? err.message : "Failed to query Stellar Testnet Horizon");
    } finally {
      setLoadingAccount(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (connectedAddress) {
      inspectAccount(connectedAddress);
    } else {
      setAccountInfo(null);
    }
  }, [connectedAddress, inspectAccount]);

  const handleLinkManualAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await updateWalletAddress(manualKey.trim());
      setManualKey("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid Stellar public key");
    }
  };

  const handleVerifyTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyHash.trim()) return;
    setVerifying(true);
    setError(null);
    setVerifyResult(null);
    try {
      const res = await apiRequest<{ verification: any }>(
        `/api/stellar/verify/${encodeURIComponent(verifyHash.trim())}`
      );
      setVerifyResult(res.verification);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Transaction hash could not be verified on Stellar Testnet"
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleSorobanRead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sorobanHashInput.trim()) return;
    setQueryingSoroban(true);
    setError(null);
    setSorobanReadResult(null);
    try {
      const res = await apiRequest<{ query: any }>("/api/stellar/soroban/read", {
        method: "POST",
        body: JSON.stringify({
          method: sorobanMethod,
          hashHex: sorobanHashInput.trim(),
          purposeCode:
            sorobanMethod === "is_license_authorized"
              ? sorobanPurpose
              : undefined,
        }),
      });
      setSorobanReadResult(res.query);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Soroban contract read failed"
      );
    } finally {
      setQueryingSoroban(false);
    }
  };

  return (
    <AppShell title="Stellar & Soroban">
      {(error || walletError) && (
        <div className="rounded-md border border-danger/40 bg-danger/10 px-4 py-3 text-xs text-danger">
          {error || walletError}
        </div>
      )}

      {/* Privacy On-Chain Guarantee */}
      <div className="flex items-start gap-3 rounded-lg border border-lime-electric/30 bg-graphite px-4 py-3.5 text-xs">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-lime-electric" />
        <div className="text-muted">
          <span className="font-semibold text-offwhite">
            Zero-PII On-Chain Architecture:
          </span>{" "}
          {status?.privacyGuarantee ||
            "OVRO stores only pseudonymous HMAC identifiers, SHA-256 license/consent hashes, purpose codes, expiry timestamps, and settlement amounts on Stellar."}
          {user && (
            <div className="mt-1.5 font-mono text-[11px] text-lime-electric">
              Your On-Chain Pseudonymous ID: {user.pseudonymousId}
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Wallet Connection Card */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-lime-electric" />
                Stellar Wallets Kit (Testnet)
              </CardTitle>
              <CardDescription>
                Connect Freighter, xBull, Albedo, LOBSTR, or Hana to sign real Testnet transactions
              </CardDescription>
            </div>
            {connectedAddress ? (
              <Badge variant="lime">CONNECTED</Badge>
            ) : (
              <Badge variant="muted">DISCONNECTED</Badge>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            {connectedAddress ? (
              <div className="space-y-3">
                <div className="rounded-md border border-border bg-obsidian p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-muted">
                      Connected Address {walletName ? `(${walletName})` : ""}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => inspectAccount(connectedAddress)}
                        className="text-muted hover:text-lime-electric"
                        title="Refresh Horizon Testnet balances"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${
                            loadingAccount ? "animate-spin" : ""
                          }`}
                        />
                      </button>
                      <button
                        onClick={() => disconnectWallet()}
                        className="text-muted hover:text-danger"
                        title="Disconnect wallet"
                      >
                        <Unlink className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-1 break-all font-mono text-xs text-lime-electric">
                    {connectedAddress}
                  </div>
                </div>

                {accountInfo && (
                  <div className="rounded-md border border-border bg-obsidian/70 p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-muted">Testnet Account Status</span>
                      {accountInfo.existsOnTestnet ? (
                        <Badge variant="lime">FUNDED ON TESTNET</Badge>
                      ) : (
                        <Badge variant="warning">UNFUNDED</Badge>
                      )}
                    </div>

                    {accountInfo.existsOnTestnet ? (
                      <>
                        <div className="space-y-1.5 border-t border-border pt-2">
                          {accountInfo.balances.map((b, idx) => (
                            <div
                              key={idx}
                              className="flex items-center justify-between font-mono"
                            >
                              <span className="text-offwhite">{b.asset}</span>
                              <span className="text-lime-electric tabular-nums">
                                {Number(b.balance).toLocaleString("en-US", {
                                  maximumFractionDigits: 4,
                                })}
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="flex items-center justify-between border-t border-border pt-2 text-[11px]">
                          <span className="text-muted">Testnet USDC Trustline</span>
                          <span
                            className={
                              accountInfo.hasUsdcTrustline
                                ? "text-lime-electric"
                                : "text-warning"
                            }
                          >
                            {accountInfo.hasUsdcTrustline
                              ? "Established"
                              : "Not Established"}
                          </span>
                        </div>
                      </>
                    ) : (
                      <div className="text-[11px] text-muted">
                        This address is not yet activated on Stellar Testnet. Fund
                        it using Friendbot to submit real transactions:
                        {accountInfo.friendbotUrl && (
                          <a
                            href={accountInfo.friendbotUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-2 inline-flex items-center gap-1 text-lime-electric hover:underline"
                          >
                            Fund via Stellar Testnet Friendbot
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <Button
                  className="w-full"
                  disabled={connecting}
                  onClick={() => connectWallet()}
                >
                  <Wallet className="h-4 w-4" />
                  {connecting
                    ? "Opening Stellar Wallets Kit…"
                    : "Connect via Stellar Wallets Kit"}
                </Button>

                <form
                  onSubmit={handleLinkManualAddress}
                  className="space-y-2 border-t border-border pt-4"
                >
                  <label className="block text-[11px] text-muted">
                    Or link a read-only Testnet public key (G…) to inspect balances
                  </label>
                  <div className="flex gap-2">
                    <Input
                      value={manualKey}
                      onChange={(e) => setManualKey(e.target.value)}
                      placeholder="G..."
                      className="font-mono text-xs"
                    />
                    <Button type="submit" variant="secondary" size="sm">
                      Link
                    </Button>
                  </div>
                </form>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Honest Chain & Contract Configuration Status */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-lime-electric" />
                Soroban Contract &amp; Network Configuration
              </CardTitle>
              <CardDescription>
                Live environment audit — missing contract or asset config is reported transparently
              </CardDescription>
            </div>
            <Badge variant="muted" className="font-mono">
              {status?.stellar.network || "TESTNET"}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {status && (
              <>
                <div className="space-y-2 rounded-md border border-border bg-obsidian/70 p-3 font-mono text-[11px]">
                  <div className="flex justify-between gap-2">
                    <span className="text-muted">Horizon RPC</span>
                    <span className="truncate text-offwhite">
                      {status.stellar.horizonUrl}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted">Soroban RPC</span>
                    <span className="truncate text-offwhite">
                      {status.stellar.sorobanRpcUrl}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted">Contract ID</span>
                    <span
                      className={
                        status.stellar.sorobanContractId
                          ? "text-lime-electric"
                          : "text-warning"
                      }
                    >
                      {status.stellar.sorobanContractId
                        ? shortHash(status.stellar.sorobanContractId, 10, 8)
                        : "NOT_CONFIGURED"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted">Testnet USDC Issuer</span>
                    <span className="text-offwhite">
                      {shortHash(status.stellar.usdcIssuer, 10, 6)}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-muted">
                      Testnet Memo/ManageData Consent Anchoring
                    </span>
                    <StatusBadge
                      status={
                        status.stellar.capabilities.realTestnetMemoAnchoring
                          ? "ACTIVE"
                          : "CONFIG_REQUIRED"
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted">
                      Soroban Contract Execution (contracts/ovro-protocol)
                    </span>
                    <StatusBadge
                      status={
                        status.stellar.capabilities.sorobanContractExecution
                          ? "ACTIVE"
                          : "CONFIG_REQUIRED"
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted">
                      Soroban USDC Escrow &amp; Revenue Split
                    </span>
                    <StatusBadge
                      status={
                        status.stellar.capabilities.usdcTestnetSettlement
                          ? "ACTIVE"
                          : "CONFIG_REQUIRED"
                      }
                    />
                  </div>
                </div>

                {status.stellar.missingConfiguration.length > 0 && (
                  <div className="rounded-md border border-warning/35 bg-warning/10 p-3 space-y-1.5">
                    <div className="flex items-center gap-1.5 font-semibold text-warning">
                      <AlertCircle className="h-3.5 w-3.5" />
                      Action Needed for Full Soroban Contract Settlement
                    </div>
                    <ul className="space-y-1 text-[11px] text-offwhite/85 list-disc pl-4">
                      {status.stellar.missingConfiguration.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Live Stellar Testnet Transaction Verifier */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Search className="h-4 w-4 text-lime-electric" />
              Verify Stellar Testnet Transaction Live
            </CardTitle>
            <CardDescription>
              Query Stellar Horizon Testnet directly to confirm any anchored license, consent, or settlement transaction hash
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleVerifyTx} className="flex flex-wrap gap-2">
            <Input
              className="flex-1 min-w-[260px] font-mono text-xs"
              value={verifyHash}
              onChange={(e) => setVerifyHash(e.target.value)}
              placeholder="Paste 64-char Stellar Testnet transaction hash..."
            />
            <Button type="submit" disabled={verifying}>
              {verifying ? "Querying Horizon…" : "Verify on Testnet"}
            </Button>
          </form>

          {verifyResult && (
            <div className="rounded-md border border-lime-electric/35 bg-obsidian p-4 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold text-lime-electric">
                  <CheckCircle2 className="h-4 w-4" />
                  Verified on Stellar Testnet Ledger #{verifyResult.ledger}
                </span>
                <a
                  href={verifyResult.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-lime-electric hover:underline"
                >
                  Open in Stellar Expert
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <div className="grid gap-1.5 font-mono text-[11px] text-muted sm:grid-cols-2">
                <div>Hash: {shortHash(verifyResult.hash, 14, 10)}</div>
                <div>Timestamp: {verifyResult.createdAt}</div>
                <div>Source: {shortHash(verifyResult.sourceAccount, 10, 8)}</div>
                <div>
                  Memo ({verifyResult.memoType}): {verifyResult.memo || "—"}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Live Soroban Contract Read Inspector */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-lime-electric" />
              Live Soroban Contract Inspector (Read-Only Simulation)
            </CardTitle>
            <CardDescription>
              Simulate read-only calls directly against contracts/ovro-protocol on Stellar Testnet RPC (zero gas fee)
            </CardDescription>
          </div>
          <Badge variant={status?.stellar.sorobanContractConfigured ? "lime" : "warning"}>
            {status?.stellar.sorobanContractConfigured
              ? "LIVE RPC READY"
              : "AWAITING CONTRACT ID"}
          </Badge>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleSorobanRead} className="grid gap-3 sm:grid-cols-4">
            <Select
              value={sorobanMethod}
              onChange={(e) => setSorobanMethod(e.target.value as any)}
            >
              <option value="get_license">get_license(license_hash)</option>
              <option value="is_license_authorized">
                is_license_authorized(hash, purpose)
              </option>
              <option value="get_compute_attestation">
                get_compute_attestation(job_hash)
              </option>
              <option value="get_settlement">get_settlement(pool_id)</option>
            </Select>
            <Input
              className="sm:col-span-2 font-mono text-xs"
              value={sorobanHashInput}
              onChange={(e) => setSorobanHashInput(e.target.value)}
              placeholder="Paste 64-char SHA-256 license_hash or job_hash..."
            />
            <Button type="submit" disabled={queryingSoroban}>
              {queryingSoroban ? "Simulating…" : "Query Contract"}
            </Button>
            {sorobanMethod === "is_license_authorized" && (
              <div className="sm:col-span-2">
                <Select
                  value={sorobanPurpose}
                  onChange={(e) => setSorobanPurpose(e.target.value)}
                >
                  {UsagePurposes.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </Select>
              </div>
            )}
          </form>

          {sorobanReadResult && (
            <pre className="max-h-56 overflow-auto rounded-md border border-border bg-obsidian p-3 font-mono text-[11px] text-offwhite/90">
              {JSON.stringify(sorobanReadResult, null, 2)}
            </pre>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-[11px] text-muted">
            <span>Quick-fill verifiable Stellar Testnet records:</span>
            <button
              type="button"
              className="rounded border border-border bg-obsidian px-2 py-1 font-mono text-[10px] text-lime-electric hover:border-lime-electric/50"
              onClick={() => {
                setSorobanMethod("get_license");
                setSorobanHashInput(
                  "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90"
                );
              }}
            >
              Genesis License Hash
            </button>
            <button
              type="button"
              className="rounded border border-border bg-obsidian px-2 py-1 font-mono text-[10px] text-lime-electric hover:border-lime-electric/50"
              onClick={() => {
                setSorobanMethod("is_license_authorized");
                setSorobanPurpose("PUBLIC_HEALTH_STUDY");
                setSorobanHashInput(
                  "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90"
                );
              }}
            >
              Verify License Auth
            </button>
            <button
              type="button"
              className="rounded border border-border bg-obsidian px-2 py-1 font-mono text-[10px] text-lime-electric hover:border-lime-electric/50"
              onClick={() => {
                setSorobanMethod("get_compute_attestation");
                setSorobanHashInput(
                  "f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f00"
                );
              }}
            >
              Genesis Compute Attestation
            </button>
          </div>
        </CardContent>
      </Card>

      {/* Soroban ABI & Event Topics Reference */}
      {status?.stellar.contractSpec && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Code2 className="h-4 w-4 text-lime-electric" />
                  Soroban Contract Entrypoints ({status.stellar.contractSpec.crateName})
                </CardTitle>
                <CardDescription>
                  Rust smart contract interface in contracts/ovro-protocol/src/lib.rs
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <ul className="space-y-1.5 font-mono text-[11px] text-offwhite/85">
                {status.stellar.contractSpec.entrypoints.map((fn) => (
                  <li
                    key={fn}
                    className="rounded border border-border bg-obsidian/70 px-2.5 py-1.5 break-all"
                  >
                    {fn}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-lime-electric" />
                  Indexed On-Chain Soroban Events
                </CardTitle>
                <CardDescription>
                  Published via env.events().publish for Stellar Expert &amp; indexer auditability
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {status.stellar.contractSpec.eventTopics.map((ev) => (
                <div
                  key={ev.topic}
                  className="flex items-center justify-between gap-3 rounded border border-border bg-obsidian/70 px-3 py-2 text-xs"
                >
                  <Badge variant="lime" className="font-mono shrink-0">
                    {ev.topic}
                  </Badge>
                  <span className="text-right text-muted">{ev.description}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
