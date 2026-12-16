import { Router } from "express";
import { eq } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { LoginSchema, RegisterSchema } from "@ovro/shared";
import { getDb } from "../db";
import { users } from "../db/schema";
import {
  generatePseudonymousId,
  hashPassword,
  verifyPassword,
} from "../services/crypto";
import {
  clearAuthCookie,
  recordAuditLog,
  requireAuth,
  setAuthCookie,
  signAuthToken,
} from "../middleware/auth";
import { isValidStellarPublicKey } from "../services/stellar";

const router = Router();

router.post("/register", async (req, res) => {
  try {
    const parsed = RegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Validation failed",
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { email, password, displayName, role, organizationName, organizationDomain } =
      parsed.data;

    if (role === "ORGANIZATION" && !organizationName) {
      res.status(400).json({
        error: "organizationName is required for organization accounts",
      });
      return;
    }

    const db = getDb();
    const normalizedEmail = email.toLowerCase().trim();
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existing) {
      res.status(409).json({ error: "An account with this email already exists" });
      return;
    }

    const userId = uuidv4();
    const pseudonymousId = generatePseudonymousId(userId);
    const passwordHash = hashPassword(password);

    const [created] = await db
      .insert(users)
      .values({
        id: userId,
        email: normalizedEmail,
        passwordHash,
        displayName,
        role,
        pseudonymousId,
        organizationName: role === "ORGANIZATION" ? organizationName || null : null,
        organizationDomain: role === "ORGANIZATION" ? organizationDomain || null : null,
        kybVerified: false,
      })
      .returning();

    const token = signAuthToken({ id: created.id, role });
    setAuthCookie(res, token);

    await recordAuditLog({
      actorId: created.id,
      actorRole: role,
      action: "USER_REGISTERED",
      resourceType: "USER",
      resourceId: created.id,
      metadata: { role },
      ipAddress: req.ip,
    });

    res.status(201).json({
      token,
      user: {
        id: created.id,
        email: created.email,
        displayName: created.displayName,
        role: created.role,
        pseudonymousId: created.pseudonymousId,
        stellarPublicKey: created.stellarPublicKey,
        organizationName: created.organizationName,
        organizationDomain: created.organizationDomain,
        kybVerified: created.kybVerified,
      },
    });
  } catch (err) {
    console.error("Register error:", err);
    res.status(500).json({ error: "Registration failed" });
  }
});

router.post("/login", async (req, res) => {
  try {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid email or password format" });
      return;
    }

    const db = getDb();
    const normalizedEmail = parsed.data.email.toLowerCase().trim();
    const [found] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (!found || !verifyPassword(parsed.data.password, found.passwordHash)) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }

    const token = signAuthToken({
      id: found.id,
      role: found.role as "INDIVIDUAL" | "ORGANIZATION" | "ADMIN",
    });
    setAuthCookie(res, token);

    await recordAuditLog({
      actorId: found.id,
      actorRole: found.role,
      action: "USER_LOGIN",
      resourceType: "USER",
      resourceId: found.id,
      ipAddress: req.ip,
    });

    res.json({
      token,
      user: {
        id: found.id,
        email: found.email,
        displayName: found.displayName,
        role: found.role,
        pseudonymousId: found.pseudonymousId,
        stellarPublicKey: found.stellarPublicKey,
        organizationName: found.organizationName,
        organizationDomain: found.organizationDomain,
        kybVerified: found.kybVerified,
      },
    });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ error: "Authentication failed" });
  }
});

router.post("/logout", (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.put("/wallet", requireAuth, async (req, res) => {
  try {
    const publicKey =
      typeof req.body?.stellarPublicKey === "string"
        ? req.body.stellarPublicKey.trim()
        : "";

    if (publicKey && !isValidStellarPublicKey(publicKey)) {
      res.status(400).json({
        error: "Invalid Stellar public key. Must be a valid G... Ed25519 address.",
      });
      return;
    }

    const db = getDb();
    await db
      .update(users)
      .set({ stellarPublicKey: publicKey || null })
      .where(eq(users.id, req.user!.id));

    await recordAuditLog({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: publicKey ? "WALLET_CONNECTED" : "WALLET_DISCONNECTED",
      resourceType: "USER",
      resourceId: req.user!.id,
      metadata: { hasPublicKey: Boolean(publicKey) },
      ipAddress: req.ip,
    });

    res.json({
      stellarPublicKey: publicKey || null,
    });
  } catch (err) {
    console.error("Wallet link error:", err);
    res.status(500).json({ error: "Failed to update linked Stellar wallet" });
  }
});

export default router;
