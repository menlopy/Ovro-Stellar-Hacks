import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { config } from "./config/env";
import { getDbMode } from "./db";
import authRoutes from "./routes/auth";
import dashboardRoutes from "./routes/dashboard";
import vaultRoutes from "./routes/vault";
import marketplaceRoutes from "./routes/marketplace";
import licenseRoutes from "./routes/licenses";
import computeRoutes from "./routes/compute";
import revenueRoutes from "./routes/revenue";
import passportRoutes from "./routes/passport";
import stellarRoutes from "./routes/stellar";
import adminRoutes from "./routes/admin";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (config.corsOrigins.includes("*") || config.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`CORS origin not allowed: ${origin}`));
      },
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: "5mb" }));

  // General API rate limiting
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many requests, please try again later." },
  });

  // Stricter rate limit on authentication routes
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many authentication attempts, please wait." },
  });

  app.use("/api/", apiLimiter);
  app.use("/api/auth/login", authLimiter);
  app.use("/api/auth/register", authLimiter);

  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "ovro-api",
      databaseMode: getDbMode(),
      stellarNetwork: config.stellar.network,
      sorobanConfigured: Boolean(config.stellar.sorobanContractId),
      timestamp: new Date().toISOString(),
    });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/dashboard", dashboardRoutes);
  app.use("/api/vault", vaultRoutes);
  app.use("/api/marketplace", marketplaceRoutes);
  app.use("/api/licenses", licenseRoutes);
  app.use("/api/compute", computeRoutes);
  app.use("/api/revenue", revenueRoutes);
  app.use("/api/passport", passportRoutes);
  app.use("/api/stellar", stellarRoutes);
  app.use("/api/admin", adminRoutes);

  app.use((_req, res) => {
    res.status(404).json({ error: "API endpoint not found" });
  });

  return app;
}
