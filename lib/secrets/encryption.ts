import "server-only";

import {
  decryptSecret,
  encryptSecret,
  encryptionConfigFromEnv,
  SecretEncryptionError,
  type EncryptedSecret,
} from "./encryption-core";

export { SecretEncryptionError, type EncryptedSecret };

/**
 * Server-only secret locking. The key comes from
 * REELWRIGHT_SECRET_ENCRYPTION_KEY (base64, exactly 32 bytes) and is never
 * sent to the browser. There is deliberately no plaintext fallback: if the
 * key is missing or wrong, callers must refuse to store the secret.
 */
export function getSecretEncryptionConfig() {
  return encryptionConfigFromEnv({
    REELWRIGHT_SECRET_ENCRYPTION_KEY: process.env.REELWRIGHT_SECRET_ENCRYPTION_KEY,
    REELWRIGHT_SECRET_KEY_VERSION: process.env.REELWRIGHT_SECRET_KEY_VERSION,
  });
}

export function hasSecretEncryptionKey(): boolean {
  try {
    getSecretEncryptionConfig();
    return true;
  } catch {
    return false;
  }
}

export function encryptForStorage(plaintext: string, aad: string): EncryptedSecret {
  return encryptSecret(plaintext, getSecretEncryptionConfig(), aad);
}

export function decryptFromStorage(
  bundle: {
    ciphertext: string | null;
    nonce: string | null;
    key_version: number | null;
    algorithm: string | null;
  },
  aad: string,
): string {
  return decryptSecret(
    {
      ciphertext: bundle.ciphertext,
      nonce: bundle.nonce,
      keyVersion: bundle.key_version,
      algorithm: bundle.algorithm,
    },
    getSecretEncryptionConfig(),
    aad,
  );
}

/** AAD labels bind a ciphertext to one owner, table and row. */
export function gpuSecretAad(userId: string, gpuConnectionId: string): string {
  return `gpu_connection_secret:${userId}:${gpuConnectionId}`;
}

export function connectedAccountSecretAad(
  userId: string,
  connectedAccountId: string,
): string {
  return `connected_account_secret:${userId}:${connectedAccountId}`;
}
