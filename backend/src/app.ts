import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";

import healthRoutes from "./routes/health.js";
import authRoutes from "./routes/auth.js";
import investigationRoutes from "./routes/investigations.js";
import evidenceRoutes from "./routes/evidence.js";
import analysisRoutes from "./routes/analysis.js";
import verificationRoutes from "./routes/verification.js";
import investigationStatusRoutes from "./routes/investigation-status.js";
import dashboardRoutes from "./routes/dashboard.js";
import chatRoutes from "./routes/chat.js";
import explorerRoutes from "./routes/explorer.js";
import causesRoutes from "./routes/causes.js";
import reportsRoutes from "./routes/reports.js";
import { errorHandler } from "./middleware/errorHandler.js";

const app = express();

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

const defaultAllowedOrigins = [
  "https://roottrace-frontend.vercel.app",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

const configuredOrigins = (process.env.FRONTEND_URL || "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const allowedOrigins = new Set([
  ...defaultAllowedOrigins,
  ...configuredOrigins,
]);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        return callback(null, true);
      }
      const normalized = origin.trim().replace(/\/+$/, "");
      if (allowedOrigins.has(normalized)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
    methods: ["GET", "HEAD", "PUT", "PATCH", "POST", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type"],
    optionsSuccessStatus: 204,
  })
);

app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.get("/", (_req, res) => {
  res.status(200).json({
    success: true,
    service: "RootTrace backend",
    status: "alive",
    health: "/api/health",
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/investigations", investigationRoutes);
app.use("/api/investigations", evidenceRoutes);
app.use("/api/investigations", analysisRoutes);
app.use("/api/investigations", verificationRoutes);
app.use("/api/investigations", investigationStatusRoutes);
app.use("/api/investigations", chatRoutes);
app.use("/api/investigations", explorerRoutes);
app.use("/api/investigations", causesRoutes);
app.use("/api/investigations", reportsRoutes);
app.use("/api/dashboard", dashboardRoutes);

app.use(errorHandler);

export default app;
