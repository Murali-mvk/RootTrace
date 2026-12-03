
import type { Request, Response, NextFunction } from "express";

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction
) {
  console.error("Backend error:", err);

  if (res.headersSent) {
    return next(err);
  }

  const message =
    err instanceof Error
      ? err.message
      : "An unexpected error occurred";

  return res.status(500).json({
    success: false,
    message: "Internal server error",
  });
}
