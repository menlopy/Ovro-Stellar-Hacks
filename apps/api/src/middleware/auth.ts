import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { v4 as uuidv4 } from "uuid";
import { eq } from "drizzle-orm";
import type { UserRole } from "@ovro/shared";
import { config } from "../config/env";
import { getDb } from "../db";
import { auditLogs, users } from "../db/schema";

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  pseudonymousId: string;
  stellarPublicKey: string | null;
  organizationName: string | null;
  organizationDomain: string | null;
  kybVerified: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export const AUTH_COOKIE_NAME = "ovro_session";

export function signAuthToken(user: { id: string; role: UserRole }): string {
  return jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, {
    algorithm: "HS256",
    expiresIn: "7d",
  });
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.isProd,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/",
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE_NAME, { path: "/" });
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith("Bearer ")
        ? authHeader.slice(7).trim()
        : undefined;
    const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
    const token = bearerToken || cookieToken;

    if (!token) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }

    const payload = jwt.verify(token, config.jwtSecret) as {
      sub: string;
      role: UserRole;
    };

    const db = getDb();
    const [found] = await db
      .select()
      .from(users)
      .where(eq(users.id, payload.sub))
      .limit(1);

    if (!found) {
      res.status(401).json({ error: "Invalid or expired session" });
      return;
    }

    req.user = {
      id: found.id,
      email: found.email,
      displayName: found.displayName,
      role: found.role as UserRole,
      pseudonymousId: found.pseudonymousId,
      stellarPublicKey: found.stellarPublicKey,
      organizationName: found.organizationName,
      organizationDomain: found.organizationDomain,
      kybVerified: found.kybVerified,
    };

    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired authentication token" });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: `Access denied. Required role: ${allowedRoles.join(" or ")}`,
      });
      return;
    }
    next();
  };
}

export async function recordAuditLog(params: {
  actorId?: string | null;
  actorRole?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}): Promise<void> {
  try {
    const db = getDb();
    await db.insert(auditLogs).values({
      id: uuidv4(),
      actorId: params.actorId ?? null,
      actorRole: params.actorRole ?? null,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId ?? null,
      metadata: params.metadata ?? {},
      ipAddress: params.ipAddress ?? null,
    });
  } catch (err) {
    console.error("Failed to persist audit log:", err);
  }
}
