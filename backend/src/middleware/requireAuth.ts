
import type { Request, Response, NextFunction } from "express";

import { verifyToken } from "../lib/auth.js";
import { prisma } from "../lib/prisma.js";

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const token = req.cookies?.roottrace_token;

  // Check whether the cookie exists
  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Authentication required. Please log in.",
    });
  }

  // Verify the JWT
  let decoded;

  try {
    decoded = verifyToken(token);
  } catch {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired authentication token.",
    });
  }

  // Make sure the token contains a user ID
  if (
    typeof decoded === "string" ||
    typeof decoded.userId !== "string"
  ) {
    return res.status(401).json({
      success: false,
      message: "Invalid authentication token.",
    });
  }

  // Find the user in PostgreSQL
  const user = await prisma.user.findUnique({
    where: {
      id: decoded.userId,
    },
    select: {
      id: true,
      name: true,
      email: true,
    },
  });

  if (!user) {
    return res.status(401).json({
      success: false,
      message: "User account not found.",
    });
  }

  // Attach the authenticated user to the request
  req.user = user;

  // Allow the request to continue
  next();
}
