/**
 * @module encryption
 *
 * Re-exports access token encryption/decryption helpers from the shared auth package.
 * BigCommerce access tokens must always be encrypted at rest — these utilities use the
 * APP_SECRET environment variable as the encryption key via AES-GCM. All routes that
 * write or read access tokens from the database must go through these functions.
 */
export { decryptAccessToken, encryptAccessToken } from '@arcane/bigcommerce-auth';
