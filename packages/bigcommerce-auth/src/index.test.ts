import { describe, expect, it } from 'vitest';
import { decryptAccessToken, encryptAccessToken } from './encryption';
import { createBigCommerceAuth, type BigCommerceAuthDbAdapter } from './index';

describe('@arcane/bigcommerce-auth encryption helpers', () => {
  it('round-trips encrypted access tokens', () => {
    const key = Buffer.alloc(32, 7).toString('base64');
    const encrypted = encryptAccessToken('store-token', key);

    expect(encrypted).toMatch(/^enc:v1:/);
    expect(decryptAccessToken(encrypted, key)).toBe('store-token');
  });
});

describe('@arcane/bigcommerce-auth framework-neutral session helpers', () => {
  const env = {
    CLIENT_ID: 'client-id',
    CLIENT_SECRET: 'client-secret',
    AUTH_CALLBACK: 'https://apps.example.com/api/auth',
    JWT_KEY: 'test-jwt-key',
  } as NodeJS.ProcessEnv;

  const createDb = (): BigCommerceAuthDbAdapter => ({
    deleteUser: async () => undefined,
    getStoreToken: async (storeHash) => storeHash === 'abc123' ? 'access-token' : null,
    hasStoreUser: async (storeHash, userId) => storeHash === 'abc123' && userId === '7',
    revokeStore: async () => undefined,
    setStore: async () => undefined,
    setStoreUser: async () => undefined,
    setUser: async () => undefined,
  });

  it('resolves a session from a cookie value without a NextRequest', async () => {
    const auth = createBigCommerceAuth({
      db: createDb(),
      env,
      sessionCookieName: 'bc_app_session',
    });
    const encoded = auth.encodePayload({
      context: 'store/abc123',
      user: { id: 7, email: 'owner@example.com' },
    });

    await expect(auth.getSessionFromCookieValue(encoded)).resolves.toEqual({
      accessToken: 'access-token',
      storeHash: 'abc123',
      user: { id: 7, email: 'owner@example.com' },
    });
  });

  it('resolves a session from a standard cookie header', async () => {
    const auth = createBigCommerceAuth({
      db: createDb(),
      env,
      sessionCookieName: 'bc_app_session',
    });
    const encoded = auth.encodePayload({
      context: 'store/abc123',
      user: { id: 7 },
    });

    await expect(auth.getSessionFromRequest({
      headers: new Headers({
        cookie: `other=value; bc_app_session=${encodeURIComponent(encoded)}`,
      }),
    })).resolves.toMatchObject({
      accessToken: 'access-token',
      storeHash: 'abc123',
    });
  });
});
