import { describe, expect, it } from 'vitest';
import { decryptStoredAccessToken, encryptStoreAccessToken } from '../store-tokens';

describe('Canvas V2 store tokens', () => {
  it('round-trips BigCommerce access tokens with the shared encryption format', () => {
    process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
    const encrypted = encryptStoreAccessToken('bc-token');

    expect(encrypted).toMatch(/^enc:v1:/);
    expect(decryptStoredAccessToken(encrypted)).toBe('bc-token');
  });

  it('rejects plaintext database tokens', () => {
    expect(() => decryptStoredAccessToken('plain-token')).toThrow('Stored BigCommerce access token is not encrypted.');
  });
});
