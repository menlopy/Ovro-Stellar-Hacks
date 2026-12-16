"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  Activity,
  CheckCircle2,
  Database,
  Scale,
  ShieldCheck,
  Users,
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
  Input,
  StatCard,
  StatusBadge,
} from "@/components/ui/primitives";
import { apiRequest } from "@/lib/api";
import { formatDateTime, formatNumber, formatUsd, shortHash } from "@/lib/utils";

export default function AdminOperationsPage() {
  const [ops, setOps] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [commissionBps, setCommissionBps] = useState(1200);
  const [qualityWeight, setQualityWeight] = useState(0.35);
  const [quantityWeight, setQuantityWeight] = useState(0.25);
  const [freshnessWeight, setFreshnessWeight] = useState(0.2);
  const [relevanceWeight, setRelevanceWeight] = useState(0.2);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadOps = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiRequest<any>("/api/admin/operations");
      setOps(res);
      if (res.revenueConfig) {
        setCommissionBps(res.revenueConfig.platformCommissionBps);
        setQualityWeight(res.revenueConfig.qualityWeight);
        setQuantityWeight(res.revenueConfig.quantityWeight);
        setFreshnessWeight(res.revenueConfig.freshnessWeight);
        setRelevanceWeight(res.revenueConfig.relevanceWeight);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Administrator role required to access operations console"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOps();
  }, [loadOps]);

  const handleSaveRevenueConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest("/api/admin/revenue-config", {
        method: "PUT",
        body: JSON.stringify({
          platformCommissionBps: commissionBps,
          qualityWeight,
          quantityWeight,
          freshnessWeight,
          relevanceWeight,
        }),
      });
      setNotice("Updated Fair Revenue Engine commission and factor weights.");
      await loadOps();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save config");
    } finally {
      setSavingConfig(false);
    }
  };

  const handleToggleKyb = async (userId: string, nextVal: boolean) => {
    try {
      await apiRequest(`/api/admin/users/${userId}/verify-kyb`, {
        method: "PATCH",
        body: JSON.stringify({ kybVerified: nextVal }),
      });
      await loadOps();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update KYB status");
    }
  };

  return (
    <AppShell title="Operations">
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

      {loading || !ops ? (
        <div className="h-52 animate-pulse rounded-lg border border-border bg-graphite" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Total Platform Volume"
              value={formatUsd(ops.totals.grossVolumeUsd)}
              sublabel={`Commission: ${formatUsd(ops.totals.commissionUsd)}`}
              accent
            />
            <StatCard
              label="Registered Accounts"
              value={ops.totals.users}
              sublabel={`DB Engine: ${ops.system.databaseMode.toUpperCase()}`}
              icon={<Users className="h-4 w-4" />}
            />
            <StatCard
              label="Encrypted Vault Assets"
              value={ops.totals.datasets}
              sublabel={`${formatNumber(ops.totals.records)} total rows encrypted`}
              icon={<Database className="h-4 w-4" />}
            />
            <StatCard
              label="Licenses & Compute"
              value={`${ops.totals.activeLicenses} active`}
              sublabel={`${ops.totals.revokedLicenses} revoked · ${ops.totals.computeJobs} compute jobs`}
              icon={<Activity className="h-4 w-4" />}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Revenue Rules Configuration */}
            <Card>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Scale className="h-4 w-4 text-lime-electric" />
                    Fair Revenue Engine Configuration
                  </CardTitle>
                  <CardDescription>
                    Adjust transparent platform commission (bps) and contributor scoring factors
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveRevenueConfig} className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs text-muted">
                      Platform Commission (Basis Points: 1200 = 12.0%, max 3000)
                    </label>
                    <Input
                      type="number"
                      min={0}
                      max={3000}
                      value={commissionBps}
                      onChange={(e) => setCommissionBps(Number(e.target.value))}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs text-muted">
                        Quality Weight
                      </label>
                      <Input
                        type="number"
                        step="0.05"
                        min={0}
                        max={1}
                        value={qualityWeight}
                        onChange={(e) => setQualityWeight(Number(e.target.value))}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-muted">
                        Quantity Weight
                      </label>
                      <Input
                        type="number"
                        step="0.05"
                        min={0}
                        max={1}
                        value={quantityWeight}
                        onChange={(e) => setQuantityWeight(Number(e.target.value))}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-muted">
                        Freshness Weight
                      </label>
                      <Input
                        type="number"
                        step="0.05"
                        min={0}
                        max={1}
                        value={freshnessWeight}
                        onChange={(e) => setFreshnessWeight(Number(e.target.value))}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-muted">
                        Relevance Weight
                      </label>
                      <Input
                        type="number"
                        step="0.05"
                        min={0}
                        max={1}
                        value={relevanceWeight}
                        onChange={(e) => setRelevanceWeight(Number(e.target.value))}
                      />
                    </div>
                  </div>
                  <Button type="submit" size="sm" disabled={savingConfig}>
                    {savingConfig ? "Saving Rules…" : "Update Revenue Rules"}
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Organization KYB Directory */}
            <Card>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-lime-electric" />
                    Accounts &amp; Organization KYB Verification
                  </CardTitle>
                  <CardDescription>
                    Verify organizations before contributors approve high-value data requests
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="max-h-80 space-y-2.5 overflow-y-auto">
                {ops.users.map((u: any) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-3 rounded-md border border-border bg-obsidian/70 px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-semibold text-offwhite">
                          {u.organizationName || u.displayName}
                        </span>
                        <Badge variant={u.role === "ADMIN" ? "lime" : "muted"}>
                          {u.role}
                        </Badge>
                      </div>
                      <div className="truncate text-[11px] text-muted">
                        {u.email} · {shortHash(u.pseudonymousId, 10, 4)}
                      </div>
                    </div>
                    {u.role === "ORGANIZATION" && (
                      <Button
                        size="sm"
                        variant={u.kybVerified ? "secondary" : "primary"}
                        onClick={() => handleToggleKyb(u.id, !u.kybVerified)}
                      >
                        {u.kybVerified ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5 text-lime-electric" />
                            Verified
                          </>
                        ) : (
                          "Verify KYB"
                        )}
                      </Button>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          {/* Audit Logs */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>System Security &amp; Consent Audit Log</CardTitle>
                <CardDescription>
                  Server-side append-only trail of authentication, dataset ingestion, approvals, revocations, and compute executions
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <div className="max-h-96 overflow-auto rounded-md border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-border bg-obsidian text-[10px] uppercase text-muted">
                    <tr>
                      <th className="px-3 py-2">Timestamp</th>
                      <th className="px-3 py-2">Action</th>
                      <th className="px-3 py-2">Role</th>
                      <th className="px-3 py-2">Resource</th>
                      <th className="px-3 py-2">Metadata</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border font-mono text-[11px]">
                    {ops.auditLogs.map((log: any) => (
                      <tr key={log.id} className="bg-graphite-subtle/40">
                        <td className="px-3 py-2 text-muted whitespace-nowrap">
                          {formatDateTime(log.createdAt)}
                        </td>
                        <td className="px-3 py-2 text-lime-electric">
                          {log.action}
                        </td>
                        <td className="px-3 py-2 text-offwhite">
                          {log.actorRole || "SYSTEM"}
                        </td>
                        <td className="px-3 py-2 text-muted">
                          {log.resourceType}{" "}
                          {log.resourceId ? shortHash(log.resourceId, 8, 4) : ""}
                        </td>
                        <td className="px-3 py-2 text-muted max-w-xs truncate">
                          {JSON.stringify(log.metadata || {})}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </AppShell>
  );
}
