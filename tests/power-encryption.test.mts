import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { formatAuthErrorLog } from "../lib/auth/error-log.ts";
import {
  decryptSecret,
  encryptSecret,
  encryptionConfigFromEnv,
  parseEncryptionKey,
  SecretEncryptionError,
} from "../lib/secrets/encryption-core.ts";
import {
  isValidPairingCode,
  normalizePairingCode,
  validateRunPodApiKey,
  validateRunPodEndpointId,
} from "../lib/power/validation.ts";
import {
  generateHelperToken,
  generatePairingCode,
  hashHelperToken,
  hashPairingCode,
  isHelperTokenShape,
} from "../lib/helper/tokens.ts";
import {
  parseJsonObject,
  validateRecipeKey,
  validateTestCounts,
} from "../lib/admin/recipe-validation.ts";

const fakeKey = randomBytes(32).toString("base64");
const config = encryptionConfigFromEnv({
  REELWRIGHT_SECRET_ENCRYPTION_KEY: fakeKey,
  REELWRIGHT_SECRET_KEY_VERSION: "1",
});
const aad = "gpu_connection_secret:user-1:connection-1";

test("auth error log keeps code/status and redacts email, URL and tokens", () => {
  const log = formatAuthErrorLog("signup", {
    code: "unexpected_failure",
    status: 500,
    name: "AuthApiError",
    message:
      "Failed for youngkhal567@gmail.com at https://example.com/auth/callback?code=secret123 with sb_secret_abcdefghijklmnopqrstuvwxyz",
  });
  assert.equal(log.operation, "signup");
  assert.equal(log.code, "unexpected_failure");
  assert.equal(log.status, 500);
  assert.ok(!log.message.includes("youngkhal567"));
  assert.ok(!log.message.includes("secret123"));
  assert.ok(!log.message.includes("sb_secret_"));
});

test("secret encryption round-trips with AES-256-GCM and AAD", () => {
  const bundle = encryptSecret("runpod-key-for-test-only", config, aad);
  assert.equal(bundle.algorithm, "aes-256-gcm");
  assert.equal(bundle.keyVersion, 1);
  assert.ok(!bundle.ciphertext.includes("runpod-key"));
  const plain = decryptSecret(
    {
      ciphertext: bundle.ciphertext,
      nonce: bundle.nonce,
      keyVersion: bundle.keyVersion,
      algorithm: bundle.algorithm,
    },
    config,
    aad,
  );
  assert.equal(plain, "runpod-key-for-test-only");
});

test("tampered ciphertext fails to decrypt", () => {
  const bundle = encryptSecret("secret-value", config, aad);
  const bytes = Buffer.from(bundle.ciphertext, "base64url");
  bytes[0] = bytes[0] ^ 1;
  assert.throws(
    () =>
      decryptSecret(
        {
          ciphertext: bytes.toString("base64url"),
          nonce: bundle.nonce,
          keyVersion: bundle.keyVersion,
          algorithm: bundle.algorithm,
        },
        config,
        aad,
      ),
    (error: unknown) =>
      error instanceof SecretEncryptionError && error.code === "secret_decrypt_failed",
  );
});

test("wrong AAD and wrong key fail to decrypt", () => {
  const bundle = encryptSecret("secret-value", config, aad);
  const stored = {
    ciphertext: bundle.ciphertext,
    nonce: bundle.nonce,
    keyVersion: bundle.keyVersion,
    algorithm: bundle.algorithm,
  };
  assert.throws(() => decryptSecret(stored, config, "gpu_connection_secret:other:connection-1"));
  const otherConfig = encryptionConfigFromEnv({
    REELWRIGHT_SECRET_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  });
  assert.throws(() => decryptSecret(stored, otherConfig, aad));
});

test("missing or invalid encryption key fails clearly", () => {
  assert.throws(
    () => parseEncryptionKey(undefined),
    (error: unknown) =>
      error instanceof SecretEncryptionError && error.code === "secret_key_missing",
  );
  assert.throws(
    () => parseEncryptionKey(Buffer.from("too short").toString("base64")),
    (error: unknown) =>
      error instanceof SecretEncryptionError && error.code === "secret_key_invalid",
  );
  assert.throws(() =>
    encryptionConfigFromEnv({
      REELWRIGHT_SECRET_ENCRYPTION_KEY: fakeKey,
      REELWRIGHT_SECRET_KEY_VERSION: "zero",
    }),
  );
});

test("RunPod endpoint validation rejects URLs (SSRF guard)", () => {
  assert.equal(validateRunPodEndpointId("abc123XYZ_-"), null);
  assert.ok(validateRunPodEndpointId("https://evil.example.com/steal"));
  assert.ok(validateRunPodEndpointId("api.runpod.ai"));
  assert.ok(validateRunPodEndpointId("../admin"));
  assert.equal(validateRunPodApiKey("abcdefghij123456"), null);
  assert.ok(validateRunPodApiKey("has spaces in it"));
});

test("pairing codes and helper tokens are hashed, never stored plain", () => {
  const code = generatePairingCode();
  assert.ok(isValidPairingCode(code.plain));
  assert.equal(normalizePairingCode(code.plain), code.normalized);
  assert.equal(hashPairingCode(code.plain), code.hash);
  assert.match(code.hash, /^[a-f0-9]{64}$/);
  assert.ok(!code.hash.includes(code.normalized));

  const token = generateHelperToken();
  assert.ok(isHelperTokenShape(token.plain));
  assert.equal(hashHelperToken(token.plain), token.hash);
  assert.match(token.hash, /^[a-f0-9]{64}$/);
});

test("recipe validation checks keys, JSON objects and test counts", () => {
  assert.equal(validateRecipeKey("recipe-1"), null);
  assert.ok(validateRecipeKey("Recipe 1!"));
  assert.deepEqual(parseJsonObject('{"a":1}', "Workflow"), { value: { a: 1 } });
  assert.ok("error" in parseJsonObject("[1,2]", "Workflow"));
  assert.ok("error" in parseJsonObject("{nope", "Workflow"));
  assert.equal(validateTestCounts(20, 17, 3), null);
  assert.ok(validateTestCounts(20, 18, 3));
});
