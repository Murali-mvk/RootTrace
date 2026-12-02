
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
import { errorHandler } from "./middleware/errorHandler.js";

const app = express();

// ----------------------------------
// SECURITY MIDDLEWARE
// ----------------------------------

app.use(helmet());

// ----------------------------------
// CORS CONFIGURATION
// ----------------------------------

const allowedOrigins = (
  process.env.FRONTEND_URL || "http://localhost:5173"
)
  .split(",")
  .map((origin) => origin.trim());

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);

// ----------------------------------
// REQUEST PARSING
// ----------------------------------

app.use(express.json({ limit: "1mb" }));

app.use(express.urlencoded({ extended: true }));

app.use(cookieParser());

// ----------------------------------
// API ROUTES
// ----------------------------------

app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/investigations", investigationRoutes);
app.use("/api/investigations", evidenceRoutes);
app.use("/api/investigations", analysisRoutes);
app.use("/api/investigations", verificationRoutes);

app.use("/api/investigations", investigationStatusRoutes);
app.use("/api/dashboard", dashboardRoutes);
// ----------------------------------
// ERROR HANDLING
// ----------------------------------

app.use(errorHandler);

export default app;
