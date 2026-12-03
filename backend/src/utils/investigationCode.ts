
import { randomBytes } from "node:crypto";

export function generateInvestigationCode(): string {
  const randomPart = randomBytes(4)
    .toString("hex")
    .toUpperCase();

  return `RT-${randomPart}`;
}
