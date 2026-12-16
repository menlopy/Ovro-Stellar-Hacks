import { v4 as uuidv4 } from "uuid";
import { eq } from "drizzle-orm";
import { getDb, initDatabase } from "./index";
import { revenueConfigs, users } from "./schema";
import { generatePseudonymousId, hashPassword } from "../services/crypto";
import { DEFAULT_REVENUE_CONFIG } from "../services/revenue";

/**
 * Clean protocol bootstrap: ensures default Fair Revenue config and one
 * platform Administrator account exist. Zero dummy users, zero fake datasets,
 * zero pre-filled transactions.
 */
export async function seedIfEmpty() {
  const db = getDb();

  // 1. Ensure default Fair Revenue Engine configuration exists
  const [existingConfig] = await db
    .select({ id: revenueConfigs.id })
    .from(revenueConfigs)
    .where(eq(revenueConfigs.id, "default"))
    .limit(1);

  if (!existingConfig) {
    await db.insert(revenueConfigs).values({
      ...DEFAULT_REVENUE_CONFIG,
      updatedBy: "system-bootstrap",
    });
  }

  // 2. Ensure one bootstrap Administrator account exists
  const adminEmail = (process.env.ADMIN_EMAIL || "admin@ovro.io")
    .toLowerCase()
    .trim();
  const adminPassword = process.env.ADMIN_PASSWORD || "OvroAdmin2026!";

  const [existingAdmin] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, adminEmail))
    .limit(1);

  if (!existingAdmin) {
    const adminId = uuidv4();
    await db.insert(users).values({
      id: adminId,
      email: adminEmail,
      passwordHash: hashPassword(adminPassword),
      displayName: "OVRO Administrator",
      role: "ADMIN",
      pseudonymousId: generatePseudonymousId(adminId),
      stellarPublicKey: null,
      organizationName: "OVRO",
      organizationDomain: "ovro.io",
      kybVerified: true,
    });
    console.log(`[OVRO Bootstrap] Created initial admin account (${adminEmail}).`);
    return { bootstrapped: true };
  }

  return { bootstrapped: false };
}

if (require.main === module) {
  initDatabase()
    .then(() => seedIfEmpty())
    .then((r) => {
      console.log("[OVRO Bootstrap] Result:", r);
      process.exit(0);
    })
    .catch((err) => {
      console.error("[OVRO Bootstrap] Error:", err);
      process.exit(1);
    });
}
