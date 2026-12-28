// PC Helper pairing codes and bearer tokens. Only SHA-256 hashes are
// stored; plain values are shown/returned exactly once. Kept free of
// server/database imports so tests can import it directly.

import { createHash, randomBytes, randomInt } from "node:crypto";
import { formatPairingCode, normalizePairingCode } from "../power/validation.ts";

// No 0/O/1/I/L, so codes are easy to type from the screen into the app.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const PAIRING_CODE_LENGTH = 12;
export const PAIRING_CODE_TTL_MINUTES = 15;
export const PAIRING_MAX_ATTEMPTS = 5;

export function generatePairingCode(): { plain: string; normalized: string; hash: string } {
  let normalized = "";
  for (let i = 0; i < PAIRING_CODE_LENGTH; i += 1) {
    normalized += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return {
    plain: formatPairingCode(normalized),
    normalized,
    hash: hashPairingCode(normalized),
  };
}

export function hashPairingCode(code: string): string {
  return createHash("sha256")
    .update(`reelwright-pairing:${normalizePairingCode(code)}`, "utf8")
    .digest("hex");
}

export function generateHelperToken(): { plain: string; hash: string } {
  const plain = `rwh_${randomBytes(32).toString("base64url")}`;
  return { plain, hash: hashHelperToken(plain) };
}

export function hashHelperToken(token: string): string {
  return createHash("sha256")
    .update(`reelwright-helper:${token.trim()}`, "utf8")
    .digest("hex");
}

export function isHelperTokenShape(token: string): boolean {
  return /^rwh_[A-Za-z0-9_-]{40,}$/.test(token.trim());
}
