"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  Database,
  Eye,
  Lock,
  Pause,
  Play,
  Plus,
  Settings2,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import {
  DataCategories,
  DataCategoryLabels,
  UsagePurposes,
  UsagePurposeLabels,
  type DataCategory,
  type DatasetPermissions,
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
import { formatDate, formatNumber, formatUsd, shortHash } from "@/lib/utils";

interface VaultDataset {
  id: string;
  title: string;
  description: string;
  category: DataCategory;
  recordCount: number;
  qualityScore: number;
  freshnessScore: number;
  estimatedValueUsd: number;
  permissions: DatasetPermissions;
  contentSha256: string;
  isSynthetic: boolean;
  status: string;
  schemaSummary: {
    fields: string[];
    numericFields: string[];
    categoricalFields: string[];
    samplePreviewRedacted: Record<string, unknown>[];
  };
  activeLicensesCount: number;
  pendingLicensesCount: number;
  totalEarnedUsd: number;
  createdAt: string;
}

export default function PersonalDataVaultPage() {
  const [datasets, setDatasets] = useState<VaultDataset[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [showCreate, setShowCreate] = useState(false);
  const [selectedDataset, setSelectedDataset] = useState<VaultDataset | null>(null);
  const [editingPerms, setEditingPerms] = useState<DatasetPermissions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create Dataset Form State
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<DataCategory>("FITNESS");
  const [ingestMode, setIngestMode] = useState<"synthetic" | "json">("synthetic");
  const [syntheticCount, setSyntheticCount] = useState(90);
  const [rawJson, setRawJson] = useState(
    '[\n  {"date": "2026-12-01", "steps": 8420, "sleep_hours": 7.4, "resting_hr_bpm": 61, "primary_activity": "Running"},\n  {"date": "2026-12-02", "steps": 10250, "sleep_hours": 7.8, "resting_hr_bpm": 59, "primary_activity": "Running"},\n  {"date": "2026-12-03", "steps": 6300, "sleep_hours": 6.9, "resting_hr_bpm": 64, "primary_activity": "Walking"},\n  {"date": "2026-12-04", "steps": 9100, "sleep_hours": 7.2, "resting_hr_bpm": 60, "primary_activity": "Strength"},\n  {"date": "2026-12-05", "steps": 11400, "sleep_hours": 8.0, "resting_hr_bpm": 58, "primary_activity": "Running"}\n]'
  );
  const [submitting, setSubmitting] = useState(false);

  const loadVault = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiRequest<{ datasets: VaultDataset[] }>("/api/vault");
      setDatasets(res.datasets);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load vault");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadVault();
  }, [loadVault]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      let records: Record<string, unknown>[] | undefined;
      if (ingestMode === "json") {
        const parsed = JSON.parse(rawJson);
        if (!Array.isArray(parsed) || parsed.length < 5) {
          throw new Error("JSON upload must be an array of at least 5 records.");
        }
        records = parsed;
      }

      await apiRequest("/api/vault", {
        method: "POST",
        body: JSON.stringify({
          title,
          description,
          category,
          generateSynthetic: ingestMode === "synthetic",
          syntheticRecordCount: syntheticCount,
          records,
        }),
      });

      setShowCreate(false);
      setTitle("");
      setDescription("");
      setNotice("Dataset encrypted with AES-256-GCM and added to your Personal Data Vault.");
      await loadVault();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavePermissions = async () => {
    if (!selectedDataset || !editingPerms) return;
    try {
      await apiRequest(`/api/vault/${selectedDataset.id}/permissions`, {
        method: "PATCH",
        body: JSON.stringify({ permissions: editingPerms }),
      });
      setNotice(`Updated access permissions for "${selectedDataset.title}".`);
      setSelectedDataset(null);
      setEditingPerms(null);
      await loadVault();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save permissions");
    }
  };

  const handleToggleStatus = async (ds: VaultDataset) => {
    const next = ds.status === "ACTIVE" ? "PAUSED" : "ACTIVE";
    try {
      await apiRequest(`/api/vault/${ds.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: next }),
      });
      await loadVault();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update status");
    }
  };

  const handleDelete = async (ds: VaultDataset) => {
    try {
      await apiRequest(`/api/vault/${ds.id}`, { method: "DELETE" });
      setNotice(`Deleted encrypted object for "${ds.title}".`);
      await loadVault();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    }
  };

  const filtered =
    categoryFilter === "ALL"
      ? datasets
      : datasets.filter((d) => d.category === categoryFilter);

  return (
    <AppShell
      title="Data Vault"
      actions={
        <Button size="sm" onClick={() => setShowCreate((v) => !v)}>
          <Plus className="h-3.5 w-3.5" />
          {showCreate ? "Close" : "Add Dataset"}
        </Button>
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

      {/* Create Dataset Panel */}
      {showCreate && (
        <Card className="border-lime-electric/30">
          <CardHeader>
            <div>
              <CardTitle>Ingest New Personal Dataset</CardTitle>
              <CardDescription>
                Payloads are hashed (SHA-256) and encrypted at rest using AES-256-GCM before storage
              </CardDescription>
            </div>
            <Badge variant="lime">
              <Lock className="h-3 w-3" />
              AES-256-GCM
            </Badge>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-muted">
                    Dataset Title
                  </label>
                  <Input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Q1 Wearable Recovery & HRV Stream"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-muted">
                    Data Category
                  </label>
                  <Select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as DataCategory)}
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
                <label className="mb-1.5 block text-xs font-medium text-muted">
                  Description &amp; Provenance
                </label>
                <Textarea
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the metrics, device or source, and timeframe covered..."
                />
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={ingestMode === "synthetic" ? "primary" : "secondary"}
                  onClick={() => setIngestMode("synthetic")}
                >
                  Generate Realistic Synthetic Dataset
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={ingestMode === "json" ? "primary" : "secondary"}
                  onClick={() => setIngestMode("json")}
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload JSON Records
                </Button>
              </div>

              {ingestMode === "synthetic" ? (
                <div className="max-w-xs">
                  <label className="mb-1.5 block text-xs font-medium text-muted">
                    Synthetic Record Count (20 – 1,000)
                  </label>
                  <Input
                    type="number"
                    min={20}
                    max={1000}
                    value={syntheticCount}
                    onChange={(e) => setSyntheticCount(Number(e.target.value))}
                  />
                </div>
              ) : (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-muted">
                    JSON Array of Records (PII fields are automatically stripped during compute)
                  </label>
                  <Textarea
                    className="min-h-[150px] font-mono text-xs"
                    value={rawJson}
                    onChange={(e) => setRawJson(e.target.value)}
                  />
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowCreate(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? "Encrypting & Storing…" : "Encrypt & Store in Vault"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setCategoryFilter("ALL")}
          className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
            categoryFilter === "ALL"
              ? "border-lime-electric/50 bg-lime-electric/12 text-lime-electric"
              : "border-border bg-graphite text-muted hover:text-offwhite"
          }`}
        >
          All Categories ({datasets.length})
        </button>
        {DataCategories.map((cat) => {
          const count = datasets.filter((d) => d.category === cat).length;
          return (
            <button
              key={cat}
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                categoryFilter === cat
                  ? "border-lime-electric/50 bg-lime-electric/12 text-lime-electric"
                  : "border-border bg-graphite text-muted hover:text-offwhite"
              }`}
            >
              {DataCategoryLabels[cat]} ({count})
            </button>
          );
        })}
      </div>

      {/* Dataset Cards */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-52 animate-pulse rounded-lg border border-border bg-graphite"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No datasets in this category"
          description="Contribute a synthetic or uploaded dataset to encrypt it in your vault and make it eligible for licensing."
          icon={<Database className="h-6 w-6" />}
          action={
            <Button size="sm" onClick={() => setShowCreate(true)}>
              Contribute Dataset
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((ds) => (
            <SpotlightCard key={ds.id} className="flex flex-col justify-between">
              <CardHeader>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="neutral">
                      {DataCategoryLabels[ds.category]}
                    </Badge>
                    <StatusBadge status={ds.status} />
                    {ds.isSynthetic && (
                      <Badge variant="muted" className="font-mono text-[10px]">
                        SYNTHETIC DEMO
                      </Badge>
                    )}
                  </div>
                  <CardTitle className="mt-2.5 text-base">{ds.title}</CardTitle>
                  <CardDescription>{ds.description}</CardDescription>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="grid grid-cols-4 gap-2 rounded-md border border-border bg-obsidian/70 p-3 text-center">
                  <div>
                    <div className="text-[10px] uppercase text-muted">Records</div>
                    <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums">
                      {formatNumber(ds.recordCount)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-muted">Quality</div>
                    <div className="mt-0.5 font-mono text-xs font-semibold text-lime-electric tabular-nums">
                      {ds.qualityScore}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-muted">Freshness</div>
                    <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums">
                      {ds.freshnessScore}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-muted">Earned</div>
                    <div className="mt-0.5 font-mono text-xs font-semibold text-lime-electric tabular-nums">
                      {formatUsd(ds.totalEarnedUsd)}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 text-[11px] text-muted">
                  <div className="flex items-center justify-between">
                    <span>Allowed Purposes</span>
                    <span className="text-offwhite">
                      {ds.permissions.allowedPurposes.length} scopes
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Minimum Payout / Max Term</span>
                    <span className="font-mono text-offwhite">
                      {formatUsd(ds.permissions.minPayoutUsd)} · {ds.permissions.maxLicenseDays}d
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Encrypted SHA-256 Digest</span>
                    <span className="font-mono text-offwhite">
                      {shortHash(ds.contentSha256, 10, 6)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Licenses</span>
                    <span className="text-offwhite">
                      {ds.activeLicensesCount} active · {ds.pendingLicensesCount} pending
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  <span className="text-[10px] text-muted">
                    Added {formatDate(ds.createdAt)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setSelectedDataset(ds);
                        setEditingPerms({ ...ds.permissions });
                      }}
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                      Permissions &amp; Schema
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleToggleStatus(ds)}
                      title={ds.status === "ACTIVE" ? "Pause discovery" : "Resume discovery"}
                    >
                      {ds.status === "ACTIVE" ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5 text-lime-electric" />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDelete(ds)}
                      title="Delete encrypted dataset"
                      className="hover:text-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </SpotlightCard>
          ))}
        </div>
      )}

      {/* Permissions & Schema Inspector Modal */}
      {selectedDataset && editingPerms && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <Card className="max-h-[90vh] w-full max-w-2xl overflow-y-auto">
            <CardHeader>
              <div>
                <CardTitle>{selectedDataset.title}</CardTitle>
                <CardDescription>
                  Manage Vault discovery rules, purpose limitations, and inspect redacted schema
                </CardDescription>
              </div>
              <Badge variant="lime">
                <ShieldCheck className="h-3 w-3" />
                Owner Controls
              </Badge>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex items-center justify-between rounded-md border border-border bg-obsidian p-3 text-xs">
                  <span>Allow Marketplace Pool Discovery</span>
                  <input
                    type="checkbox"
                    className="accent-[#B7F34A]"
                    checked={editingPerms.allowDiscovery}
                    onChange={(e) =>
                      setEditingPerms({
                        ...editingPerms,
                        allowDiscovery: e.target.checked,
                      })
                    }
                  />
                </label>
                <label className="flex items-center justify-between rounded-md border border-border bg-obsidian p-3 text-xs">
                  <span>Require Manual Approval per Offer</span>
                  <input
                    type="checkbox"
                    className="accent-[#B7F34A]"
                    checked={editingPerms.requireManualApproval}
                    onChange={(e) =>
                      setEditingPerms({
                        ...editingPerms,
                        requireManualApproval: e.target.checked,
                      })
                    }
                  />
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs text-muted">
                    Minimum Payout (USD)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    value={editingPerms.minPayoutUsd}
                    onChange={(e) =>
                      setEditingPerms({
                        ...editingPerms,
                        minPayoutUsd: Number(e.target.value),
                      })
                    }
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-muted">
                    Maximum License Duration (Days)
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={365}
                    value={editingPerms.maxLicenseDays}
                    onChange={(e) =>
                      setEditingPerms({
                        ...editingPerms,
                        maxLicenseDays: Number(e.target.value),
                      })
                    }
                  />
                </div>
              </div>

              <div>
                <label className="mb-2 block text-xs font-medium text-muted">
                  Permitted Usage Purposes
                </label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {UsagePurposes.map((purpose) => {
                    const checked = editingPerms.allowedPurposes.includes(purpose);
                    return (
                      <label
                        key={purpose}
                        className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs cursor-pointer ${
                          checked
                            ? "border-lime-electric/45 bg-lime-electric/10 text-offwhite"
                            : "border-border bg-obsidian text-muted"
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="accent-[#B7F34A]"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...editingPerms.allowedPurposes, purpose]
                              : editingPerms.allowedPurposes.filter(
                                  (p) => p !== purpose
                                );
                            if (next.length > 0) {
                              setEditingPerms({
                                ...editingPerms,
                                allowedPurposes: next as UsagePurpose[],
                              });
                            }
                          }}
                        />
                        <span>{UsagePurposeLabels[purpose]}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center gap-2 text-xs font-medium text-muted">
                  <Eye className="h-3.5 w-3.5 text-lime-electric" />
                  <span>Redacted Schema Preview (PII Fields Stripped)</span>
                </div>
                <pre className="max-h-40 overflow-auto rounded-md border border-border bg-obsidian p-3 font-mono text-[11px] text-offwhite/85">
                  {JSON.stringify(
                    selectedDataset.schemaSummary.samplePreviewRedacted,
                    null,
                    2
                  )}
                </pre>
              </div>

              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <Button
                  variant="ghost"
                  onClick={() => {
                    setSelectedDataset(null);
                    setEditingPerms(null);
                  }}
                >
                  Close
                </Button>
                <Button onClick={handleSavePermissions}>Save Permissions</Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
