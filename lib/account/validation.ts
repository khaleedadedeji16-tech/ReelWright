// Pure validation for account settings. No server/database imports, so
// Node's test runner can import this file directly.

import { canonicalTimeZone } from "../engagement/validation.ts";

export type AccountRole = "author" | "creator" | "fanvue";

export function isAccountRole(value: unknown): value is AccountRole {
  return value === "author" || value === "creator" || value === "fanvue";
}

export const DISPLAY_NAME_MAX = 100;

export function validateDisplayName(value: string): string | undefined {
  const text = value.trim();
  if (!text) return "Enter the name you want shown.";
  if (text.length > DISPLAY_NAME_MAX) {
    return `Use ${DISPLAY_NAME_MAX} characters or fewer.`;
  }
  return undefined;
}

/**
 * A real IANA time zone name, in its canonical spelling, or null.
 * Reuses the engagement helper so posting times and settings agree.
 */
export function parseAccountTimeZone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text || text.length > 64) return null;
  return canonicalTimeZone(text);
}

export const DELETE_REASON_MAX = 2000;

export function validateDeleteReason(value: string): string | undefined {
  if (value.trim().length > DELETE_REASON_MAX) {
    return `Use ${DELETE_REASON_MAX} characters or fewer.`;
  }
  return undefined;
}
