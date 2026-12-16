import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { initDatabase, closeDatabase } from "../src/db";
import { seedIfEmpty } from "../src/db/seed";
import { createApp } from "../src/app";
import {
  decryptStoredDataset,
  encryptAndStoreDataset,
  hashPassword,
  verifyPassword,
} from "../src/services/crypto";
import {
  calculateFairDistribution,
  DEFAULT_REVENUE_CONFIG,
} from "../src/services/revenue";
import { evaluateLicenseEligibility } from "../src/services/compute";
import { buildSettlementAllocationsStroops } from "../src/services/stellar";

describe("OVRO Clean-DB E2E Security, Licensing, Compute & Revenue Tests", () => {
  let app: ReturnType<typeof createApp>;
  let tempVaultDir: string;

  beforeAll(async () => {
    tempVaultDir = fs.mkdtempSync(path.join(os.tmpdir(), "ovro-test-vault-"));
    await initDatabase("pglite://memory");
    await seedIfEmpty(); // Bootstraps only default revenue config + 1 Admin
    app = createApp();
  });

  afterAll(async () => {
    await closeDatabase();
    fs.rmSync(tempVaultDir, { recursive: true, force: true });
  });

  it("encrypts and decrypts Personal Data Vault objects with AES-256-GCM and rejects tampering", () => {
    const sample = [
      { date: "2026-12-01", steps: 9500, resting_hr_bpm: 60 },
      { date: "2026-12-02", steps: 11200, resting_hr_bpm: 58 },
    ];
    const enc = encryptAndStoreDataset("ds-test-01", sample, tempVaultDir);
    const dec = decryptStoredDataset(
      "ds-test-01",
      enc.storageObjectKey,
      enc.encryptionIv,
      enc.encryptionAuthTag,
      tempVaultDir
    );
    expect(dec).toEqual(sample);

    expect(() =>
      decryptStoredDataset(
        "ds-wrong-id",
        enc.storageObjectKey,
        enc.encryptionIv,
        enc.encryptionAuthTag,
        tempVaultDir
      )
    ).toThrow();
  });

  it("hashes and verifies passwords with scrypt securely", () => {
    const h = hashPassword("StrongPass2026!");
    expect(h.startsWith("scrypt$")).toBe(true);
    expect(verifyPassword("StrongPass2026!", h)).toBe(true);
    expect(verifyPassword("WrongPass2026!", h)).toBe(false);
  });

  it("reconciles Fair Revenue Engine payouts down to the exact cent and rewards higher quality/freshness", () => {
    const result = calculateFairDistribution(
      333.33,
      [
        {
          recipientId: "u1",
          licenseId: "l1",
          datasetId: "d1",
          qualityScore: 95,
          recordCount: 300,
          freshnessScore: 98,
          relevanceScore: 95,
        },
        {
          recipientId: "u2",
          licenseId: "l2",
          datasetId: "d2",
          qualityScore: 65,
          recordCount: 50,
          freshnessScore: 60,
          relevanceScore: 80,
        },
        {
          recipientId: "u3",
          licenseId: "l3",
          datasetId: "d3",
          qualityScore: 80,
          recordCount: 150,
          freshnessScore: 85,
          relevanceScore: 90,
        },
      ],
      DEFAULT_REVENUE_CONFIG
    );

    const sumEntries = Number(
      result.entries.reduce((s, e) => s + e.amountUsd, 0).toFixed(2)
    );
    expect(sumEntries).toBe(result.contributorPoolUsd);
    expect(
      Number((result.platformCommissionUsd + result.contributorPoolUsd).toFixed(2))
    ).toBe(result.grossAmountUsd);
    expect(result.entries[0].amountUsd).toBeGreaterThan(
      result.entries[1].amountUsd
    );
  });

  it("blocks expired, revoked, and purpose-mismatched licenses in Consent-to-Compute gatekeeper", () => {
    const now = new Date("2026-12-15T00:00:00Z");
    const dataset = {
      id: "ds-1",
      ownerId: "owner-1",
      title: "Test",
      description: "Test",
      category: "FITNESS",
      recordCount: 100,
      qualityScore: 90,
      freshnessScore: 90,
      estimatedValueUsd: 20,
      permissions: {
        allowDiscovery: true,
        requireManualApproval: true,
        allowedPurposes: ["PUBLIC_HEALTH_STUDY"],
        minPayoutUsd: 10,
        maxLicenseDays: 90,
        allowDifferentialPrivacyCompute: true,
      },
      storageObjectKey: "ds-1.enc.bin",
      encryptionIv: "00",
      encryptionAuthTag: "00",
      contentSha256: "abc",
      isSynthetic: true,
      schemaSummary: {
        fields: [],
        numericFields: [],
        categoricalFields: [],
        samplePreviewRedacted: [],
      },
      status: "ACTIVE",
      createdAt: now,
      updatedAt: now,
    } as any;

    const dsMap = new Map([[dataset.id, dataset]]);
    const mockLicenses = [
      {
        id: "lic-expired",
        datasetId: "ds-1",
        ownerId: "owner-1",
        organizationId: "org-1",
        usagePurpose: "PUBLIC_HEALTH_STUDY",
        status: "ACTIVE",
        expiresAt: new Date("2026-12-01T00:00:00Z"),
        revokedAt: null,
      },
      {
        id: "lic-revoked",
        datasetId: "ds-1",
        ownerId: "owner-1",
        organizationId: "org-1",
        usagePurpose: "PUBLIC_HEALTH_STUDY",
        status: "REVOKED",
        expiresAt: new Date("2027-03-01T00:00:00Z"),
        revokedAt: new Date("2026-12-10T00:00:00Z"),
      },
      {
        id: "lic-wrong-purpose",
        datasetId: "ds-1",
        ownerId: "owner-1",
        organizationId: "org-1",
        usagePurpose: "MARKET_INTELLIGENCE",
        status: "ACTIVE",
        expiresAt: new Date("2027-03-01T00:00:00Z"),
        revokedAt: null,
      },
    ] as any[];

    const outcome = evaluateLicenseEligibility(
      ["lic-expired", "lic-revoked", "lic-wrong-purpose"],
      mockLicenses,
      dsMap,
      "org-1",
      "PUBLIC_HEALTH_STUDY",
      now
    );

    expect(outcome.authorized.length).toBe(0);
    expect(outcome.rejected.length).toBe(3);
  });

  it("runs complete clean-DB lifecycle: register -> vault -> RBAC -> request -> approve -> Python compute -> revoke -> Passport -> settlement RBAC", async () => {
    // 1. Register fresh Individual & Organization on clean DB
    const indReg = await request(app).post("/api/auth/register").send({
      email: "alice@example.com",
      password: "Password123!",
      displayName: "Alice Kaya",
      role: "INDIVIDUAL",
    });
    expect(indReg.status).toBe(201);
    const indToken = indReg.body.token;

    const orgReg = await request(app).post("/api/auth/register").send({
      email: "team@biolab.org",
      password: "Password123!",
      displayName: "Dr. Can",
      role: "ORGANIZATION",
      organizationName: "BioLab Research",
      organizationDomain: "biolab.org",
    });
    expect(orgReg.status).toBe(201);
    const orgToken = orgReg.body.token;

    // 2. RBAC check: Individual blocked from Admin & Org routes
    const adminBlocked = await request(app)
      .get("/api/admin/operations")
      .set("Authorization", `Bearer ${indToken}`);
    expect(adminBlocked.status).toBe(403);

    // 3. Individual ingests encrypted dataset into Personal Data Vault
    const dsRes = await request(app)
      .post("/api/vault")
      .set("Authorization", `Bearer ${indToken}`)
      .send({
        title: "Personal Fitness Biometrics",
        description: "Daily steps, resting heart rate, and sleep metrics",
        category: "FITNESS",
        generateSynthetic: true,
        syntheticRecordCount: 60,
        permissions: {
          allowDiscovery: true,
          requireManualApproval: true,
          allowedPurposes: ["PUBLIC_HEALTH_STUDY", "ACADEMIC_RESEARCH"],
          minPayoutUsd: 10,
          maxLicenseDays: 90,
          allowDifferentialPrivacyCompute: true,
        },
      });
    expect(dsRes.status).toBe(201);

    // 4. Organization submits marketplace data access request
    const reqRes = await request(app)
      .post("/api/marketplace/requests")
      .set("Authorization", `Bearer ${orgToken}`)
      .send({
        title: "Sleep & Recovery Study",
        description: "Aggregated resting HR and sleep analysis",
        category: "FITNESS",
        requiredSampleSize: 5,
        usagePurpose: "PUBLIC_HEALTH_STUDY",
        durationDays: 60,
        budgetUsd: 120,
      });
    expect(reqRes.status).toBe(201);
    expect(reqRes.body.dispatchedLicensesCount).toBe(1);
    const licenseId: string = reqRes.body.licenses[0].id;

    // 5. Individual approves the license
    const approveRes = await request(app)
      .post(`/api/licenses/${licenseId}/approve`)
      .set("Authorization", `Bearer ${indToken}`)
      .send({});
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.license.status).toBe("ACTIVE");

    // 6. Organization executes isolated Python Consent-to-Compute job (k=1 for single-contributor test)
    const jobRes = await request(app)
      .post("/api/compute/jobs")
      .set("Authorization", `Bearer ${orgToken}`)
      .send({
        title: "Clean-DB Compute Verification",
        licenseIds: [licenseId],
        analysisType: "SUMMARY_STATS",
        usagePurpose: "PUBLIC_HEALTH_STUDY",
        minKAnonymity: 1,
        epsilon: 1.5,
        grossBudgetUsd: 120,
      });
    expect(jobRes.status).toBe(201);
    expect(jobRes.body.job.status).toBe("COMPLETED");
    expect(jobRes.body.job.privacyReport.raw_records_exposed).toBe(false);
    expect(jobRes.body.job.jobHash).toMatch(/^[0-9a-f]{64}$/);
    expect(jobRes.body.distribution.breakdown.grossAmountUsd).toBe(120);

    // 7. Individual revokes license -> subsequent compute MUST be blocked (403)
    const revokeRes = await request(app)
      .post(`/api/licenses/${licenseId}/revoke`)
      .set("Authorization", `Bearer ${indToken}`)
      .send({ reason: "Revoking future access" });
    expect(revokeRes.status).toBe(200);

    const blockedJob = await request(app)
      .post("/api/compute/jobs")
      .set("Authorization", `Bearer ${orgToken}`)
      .send({
        title: "Post-Revocation Attempt",
        licenseIds: [licenseId],
        analysisType: "SUMMARY_STATS",
        usagePurpose: "PUBLIC_HEALTH_STUDY",
        minKAnonymity: 1,
        epsilon: 1.5,
      });
    expect(blockedJob.status).toBe(403);

    // 8. Data Usage Passport JSON + CSV
    const passportRes = await request(app)
      .get("/api/passport")
      .set("Authorization", `Bearer ${indToken}`);
    expect(passportRes.status).toBe(200);
    expect(passportRes.body.summary.totalEarningsUsd).toBeGreaterThan(0);

    const csvRes = await request(app)
      .get("/api/passport?format=csv")
      .set("Authorization", `Bearer ${indToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain("license_id,organization,dataset");

    // 9. Soroban stroops reconciliation + Admin settlement RBAC & honest missing-wallet check
    const reconciled = buildSettlementAllocationsStroops(333.33, 1200, [
      {
        recipientWallet: "GAOF6YZP6JFYEYJYC3XALWPPIDDWBOTC6FL4NB6ISCKP7M7MFW5FE7IK",
        licenseHash: "a".repeat(64),
        amountUsd: 293.33,
      },
    ]);
    expect(reconciled.commissionStroops + reconciled.contributorPoolStroops).toBe(
      reconciled.grossStroops
    );

    const adminLogin = await request(app).post("/api/auth/login").send({
      email: "admin@ovro.io",
      password: "OvroAdmin2026!",
    });
    expect(adminLogin.status).toBe(200);

    const distId = jobRes.body.distribution.distributionId;
    const missingWalletRes = await request(app)
      .post("/api/stellar/prepare-settlement")
      .set("Authorization", `Bearer ${adminLogin.body.token}`)
      .send({
        distributionId: distId,
        sourcePublicKey:
          "GAOF6YZP6JFYEYJYC3XALWPPIDDWBOTC6FL4NB6ISCKP7M7MFW5FE7IK",
      });
    expect(missingWalletRes.status).toBe(400);
    expect(missingWalletRes.body.error).toContain("have not linked a Stellar");
  });
});
