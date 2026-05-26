/**
 * @module encryption
 * AES-256-GCM encryption helpers for BigCommerce store access tokens.
 *
 * BigCommerce access tokens are OAuth bearer tokens that grant API access to
 * a merchant's store. They must never be stored in plaintext. This module
 * encrypts them before DB storage and decrypts them on retrieval.
 *
 * Encoding format: `enc:v1:<iv_b64>:<authTag_b64>:<ciphertext_b64>`
 * - The version tag (`v1`) allows future algorithm migrations.
 * - AES-256-GCM provides both confidentiality and integrity (via the auth tag).
 * - A fresh 12-byte random IV is generated per encryption to prevent nonce
 *   reuse, which would be catastrophic for GCM security.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ACCESS_TOKEN_PREFIX = 'enc:v1';
/** GCM recommends 96-bit (12-byte) IVs for performance and security. */
const IV_LENGTH = 12;

/**
 * Retrieves and validates the AES encryption key from the environment.
 *
 * The key must be a base64-encoded 32-byte (256-bit) value. If it is missing
 * or the wrong length, an error is thrown immediately to surface
 * misconfiguration at the call site rather than silently storing plaintext.
 *
 * @param encodedKey - Base64-encoded key string. Defaults to `TOKEN_ENCRYPTION_KEY`.
 */
const getEncryptionKey = (encodedKey = process.env.TOKEN_ENCRYPTION_KEY) => {
  if (!encodedKey) {
    throw new Error('Missing required environment variable: TOKEN_ENCRYPTION_KEY');
  }

  const key = Buffer.from(encodedKey, 'base64');

  if (key.length !== 32) {
    throw new Error('TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes.');
  }

  return key;
};

/**
 * Encrypts a BigCommerce access token using AES-256-GCM.
 *
 * Returns a colon-delimited string containing the version prefix, IV,
 * GCM auth tag, and ciphertext — all base64-encoded. This format can be
 * stored directly in the database.
 *
 * @param accessToken - Plaintext BC access token to encrypt.
 * @param encodedKey  - Optional override for the encryption key (for testing).
 */
export function encryptAccessToken(accessToken: string, encodedKey?: string) {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', getEncryptionKey(encodedKey), iv);
  const ciphertext = Buffer.concat([cipher.update(accessToken, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [
    ACCESS_TOKEN_PREFIX,
    iv.toString('base64'),
    authTag.toString('base64'),
    ciphertext.toString('base64'),
  ].join(':');
}

/**
 * Decrypts an access token previously encrypted with {@link encryptAccessToken}.
 *
 * Validates the format strictly — rejects any value that doesn't match the
 * expected `enc:v1:iv:authTag:ciphertext` structure. This prevents decrypting
 * accidentally stored plaintext tokens, which would produce garbled output.
 *
 * GCM authentication is verified automatically by `decipher.final()` —
 * tampering with the ciphertext throws before any plaintext is returned.
 *
 * @param encryptedAccessToken - Encrypted token string from the database.
 * @param encodedKey           - Optional override for the encryption key (for testing).
 */
export function decryptAccessToken(encryptedAccessToken: string, encodedKey?: string) {
  const [prefix, version, iv, authTag, ciphertext, ...rest] = encryptedAccessToken.split(':');

  // Strict format check — all five parts must be present and no extras allowed.
  if (
    prefix !== 'enc' ||
    version !== 'v1' ||
    !iv ||
    !authTag ||
    !ciphertext ||
    rest.length > 0
  ) {
    throw new Error('Stored access token is not in the expected encrypted format.');
  }

  const decipher = createDecipheriv(
    'aes-256-gcm',
    getEncryptionKey(encodedKey),
    Buffer.from(iv, 'base64'),
  );

  decipher.setAuthTag(Buffer.from(authTag, 'base64'));

  return Buffer.concat([
    decipher.update(Buffer.from(ciphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}
