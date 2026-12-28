// Generic billing webhook signature check (server/test only: node:crypto).
//
// This is ReelWright's own documented format, NOT any payment provider's:
// when a provider is chosen, its adapter must translate that provider's
// real signature scheme (and event shapes) before anything is applied.
//
// Header:  x-reelwright-signature: t=<unix seconds>,v1=<hex digest>
// Digest:  HMAC-SHA256(secret, "<t>.<raw request body>") as lowercase hex
// Freshness: timestamps more than 5 minutes from now are refused, so a
// captured request cannot be replayed later.

import { createHmac, timingSafeEqual } from "node:crypto";

export const BILLING_SIGNATURE_HEADER = "x-reelwright-signature";
export const WEBHOOK_TOLERANCE_SECONDS = 300;
/** Largest webhook body ReelWright will read: 64 KB. */
export const WEBHOOK_MAX_BODY_BYTES = 65_536;

export type WebhookVerifyResult =
  | { ok: true; timestamp: number }
  | { ok: false; reason: "missing" | "malformed" | "stale" | "mismatch" };

/** Build a signature header value. Used by tests and future adapters. */
export function signWebhookBody(
  secret: string,
  rawBody: string,
  timestampSeconds: number,
): string {
  const digest = createHmac("sha256", secret)
    .update(`${timestampSeconds}.${rawBody}`)
    .digest("hex");
  return `t=${timestampSeconds},v1=${digest}`;
}

function parseSignatureHeader(
  header: string | null | undefined,
): { timestamp: number; digest: string } | null {
  if (!header || header.length > 512) return null;
  let timestamp: number | null = null;
  let digest: string | null = null;
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    if (eq <= 0) return null;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === "t") {
      if (!/^\d{1,12}$/.test(value)) return null;
      timestamp = Number(value);
    } else if (key === "v1") {
      if (!/^[0-9a-f]{64}$/i.test(value)) return null;
      digest = value.toLowerCase();
    }
    // Unknown keys are ignored so the format can grow (for example v2).
  }
  if (timestamp === null || digest === null) return null;
  return { timestamp, digest };
}

/**
 * Check a webhook signature against the raw (unparsed) body. The compare
 * is timing-safe. Never log the secret, header or body.
 */
export function verifyWebhookSignature(options: {
  secret: string;
  rawBody: string;
  signatureHeader: string | null | undefined;
  now?: Date;
  toleranceSeconds?: number;
}): WebhookVerifyResult {
  const { secret, rawBody, signatureHeader } = options;
  if (!signatureHeader) return { ok: false, reason: "missing" };
  const parsed = parseSignatureHeader(signatureHeader);
  if (!parsed) return { ok: false, reason: "malformed" };

  const nowSeconds = Math.floor((options.now ?? new Date()).getTime() / 1000);
  const tolerance = options.toleranceSeconds ?? WEBHOOK_TOLERANCE_SECONDS;
  if (Math.abs(nowSeconds - parsed.timestamp) > tolerance) {
    return { ok: false, reason: "stale" };
  }

  const expected = createHmac("sha256", secret)
    .update(`${parsed.timestamp}.${rawBody}`)
    .digest();
  const given = Buffer.from(parsed.digest, "hex");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return { ok: false, reason: "mismatch" };
  }
  return { ok: true, timestamp: parsed.timestamp };
}

/**
 * A safe event-type label for logs and the 202 reply: only a short
 * code-shaped string from the body's `type`/`event` field, else
 * "unknown". The rest of the body is never logged or echoed.
 */
export function safeEventType(parsedBody: unknown): string {
  if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) {
    return "unknown";
  }
  const record = parsedBody as Record<string, unknown>;
  for (const field of ["type", "event"]) {
    const value = record[field];
    if (typeof value === "string" && /^[a-zA-Z0-9._-]{1,100}$/.test(value)) {
      return value;
    }
  }
  return "unknown";
}
