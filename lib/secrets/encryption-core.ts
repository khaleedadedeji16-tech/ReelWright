// AES-256-GCM secret encryption core. This file is pure Node crypto so it
// can be unit-tested; lib/secrets/encryption.ts is the server-only wrapper
// that reads the key from the environment. Never import this into browser
// code: the key must stay on the server.

import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

export const SECRET_ALGORITHM = "aes-256-gcm" as const;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

export type EncryptedSecret = {
  ciphertext: string;
  nonce: string;
  keyVersion: number;
  algorithm: typeof SECRET_ALGORITHM;
  encryptedAt: string;
};

export type SecretEncryptionConfig = {
  key: Buffer;
  keyVersion: number;
};

export class SecretEncryptionError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "SecretEncryptionError";
    this.code = code;
  }
}

function decodeBase64Strict(value: string, label: string): Buffer {
  const trimmed = value.trim();
  if (!/^[A-Za-z0-9+/=_-]+$/.test(trimmed) || trimmed.length === 0) {
    throw new SecretEncryptionError(
      "secret_key_invalid",
      `${label} is not valid base64.`,
    );
  }
  const normalized = trimmed.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const decoded = Buffer.from(padded, "base64");
  // Reject non-canonical encodings instead of silently accepting junk.
  const canonical = decoded.toString("base64").replace(/=+$/, "");
  if (canonical !== normalized.replace(/=+$/, "")) {
    throw new SecretEncryptionError(
      "secret_key_invalid",
      `${label} is not valid base64.`,
    );
  }
  return decoded;
}

export function parseEncryptionKey(value: string | undefined): Buffer {
  if (!value || !value.trim()) {
    throw new SecretEncryptionError(
      "secret_key_missing",
      "Secret encryption is not set up. Set REELWRIGHT_SECRET_ENCRYPTION_KEY to a base64-encoded 32-byte key.",
    );
  }
  const key = decodeBase64Strict(value, "REELWRIGHT_SECRET_ENCRYPTION_KEY");
  if (key.length !== KEY_BYTES) {
    throw new SecretEncryptionError(
      "secret_key_invalid",
      "REELWRIGHT_SECRET_ENCRYPTION_KEY must decode to exactly 32 bytes.",
    );
  }
  return key;
}

export function parseKeyVersion(value: string | undefined): number {
  if (value === undefined || value.trim() === "") return 1;
  const version = Number(value);
  if (!Number.isInteger(version) || version < 1 || version > 1_000_000) {
    throw new SecretEncryptionError(
      "secret_key_version_invalid",
      "REELWRIGHT_SECRET_KEY_VERSION must be a positive whole number.",
    );
  }
  return version;
}

export function encryptionConfigFromEnv(env: {
  REELWRIGHT_SECRET_ENCRYPTION_KEY?: string;
  REELWRIGHT_SECRET_KEY_VERSION?: string;
}): SecretEncryptionConfig {
  return {
    key: parseEncryptionKey(env.REELWRIGHT_SECRET_ENCRYPTION_KEY),
    keyVersion: parseKeyVersion(env.REELWRIGHT_SECRET_KEY_VERSION),
  };
}

function validateAad(aad: string): Buffer {
  const value = aad.trim();
  if (!value || value.length > 300) {
    throw new SecretEncryptionError(
      "secret_aad_invalid",
      "A short purpose label is required to lock a secret.",
    );
  }
  return Buffer.from(value, "utf8");
}

function validateConfig(config: SecretEncryptionConfig): void {
  if (!Buffer.isBuffer(config.key) || config.key.length !== KEY_BYTES) {
    throw new SecretEncryptionError(
      "secret_key_invalid",
      "Secret encryption key must be exactly 32 bytes.",
    );
  }
  if (!Number.isInteger(config.keyVersion) || config.keyVersion < 1) {
    throw new SecretEncryptionError(
      "secret_key_version_invalid",
      "Secret key version must be a positive whole number.",
    );
  }
}

export function encryptSecret(
  plaintext: string,
  config: SecretEncryptionConfig,
  aad: string,
  now: Date = new Date(),
): EncryptedSecret {
  validateConfig(config);
  if (!plaintext) {
    throw new SecretEncryptionError("secret_empty", "Refusing to store an empty secret.");
  }
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv(SECRET_ALGORITHM, config.key, nonce, {
    authTagLength: TAG_BYTES,
  });
  cipher.setAAD(validateAad(aad));
  const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const packed = Buffer.concat([body, cipher.getAuthTag()]);
  return {
    ciphertext: packed.toString("base64url"),
    nonce: nonce.toString("base64url"),
    keyVersion: config.keyVersion,
    algorithm: SECRET_ALGORITHM,
    encryptedAt: now.toISOString(),
  };
}

export function decryptSecret(
  bundle: {
    ciphertext: string | null;
    nonce: string | null;
    keyVersion: number | null;
    algorithm: string | null;
  },
  config: SecretEncryptionConfig,
  aad: string,
): string {
  validateConfig(config);
  if (
    !bundle.ciphertext ||
    !bundle.nonce ||
    bundle.keyVersion === null ||
    bundle.algorithm !== SECRET_ALGORITHM
  ) {
    throw new SecretEncryptionError(
      "secret_bundle_invalid",
      "This secret is not stored in the locked format.",
    );
  }
  if (bundle.keyVersion !== config.keyVersion) {
    throw new SecretEncryptionError(
      "secret_key_version_mismatch",
      "This secret was locked with a different key version. Restore that key version before using it.",
    );
  }
  const nonce = decodeBase64Strict(bundle.nonce, "Secret nonce");
  const packed = decodeBase64Strict(bundle.ciphertext, "Secret ciphertext");
  if (nonce.length !== NONCE_BYTES || packed.length <= TAG_BYTES) {
    throw new SecretEncryptionError(
      "secret_bundle_invalid",
      "This secret is not stored in the locked format.",
    );
  }
  const body = packed.subarray(0, packed.length - TAG_BYTES);
  const tag = packed.subarray(packed.length - TAG_BYTES);
  try {
    const decipher = createDecipheriv(SECRET_ALGORITHM, config.key, nonce, {
      authTagLength: TAG_BYTES,
    });
    decipher.setAAD(validateAad(aad));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
  } catch {
    throw new SecretEncryptionError(
      "secret_decrypt_failed",
      "This secret could not be unlocked. It may be damaged or locked for a different account or purpose.",
    );
  }
}

/** Constant-time equality for token hashes of equal length. */
export function hashesEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
