
import jwt from "jsonwebtoken";

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new Error("JWT_SECRET is missing from .env");
  }

  return secret;
}

export function generateToken(userId: string): string {
  return jwt.sign(
    { userId },
    getJwtSecret(),
    { expiresIn: "7d" }
  );
}

export function verifyToken(token: string): jwt.JwtPayload | string {
  return jwt.verify(token, getJwtSecret());
}
