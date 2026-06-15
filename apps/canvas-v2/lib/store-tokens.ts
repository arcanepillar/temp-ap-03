/**
 * @module store-tokens
 * Server-only helpers for Canvas V2 BigCommerce access token storage. Route
 * code receives plaintext tokens only after this boundary decrypts the DB value.
 */
import { decryptAccessToken, encryptAccessToken } from '@arcane/bigcommerce-auth/encryption';

/** Encrypts a BigCommerce OAuth token before it is persisted on the Store row. */
export function encryptStoreAccessToken(accessToken: string): string {
  return encryptAccessToken(accessToken);
}

/**
 * Decrypts a stored Canvas V2 access token. Plaintext database values are
 * rejected because this app is clean-slate and should never persist them.
 */
export function decryptStoredAccessToken(encryptedAccessToken: string | null | undefined): string | null {
  if (!encryptedAccessToken) return null;
  if (!encryptedAccessToken.startsWith('enc:v1:')) {
    throw new Error('Stored BigCommerce access token is not encrypted.');
  }

  return decryptAccessToken(encryptedAccessToken);
}
