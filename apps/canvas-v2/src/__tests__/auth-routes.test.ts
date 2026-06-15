import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server/app';

const {
  createClearSessionCookieHeaderMock,
  createSessionCookieHeaderMock,
  encodePayloadMock,
  getAppOriginMock,
  getBCAuthMock,
  getBCVerifyMock,
  getOrCreateCanvasPlanMock,
  removeDataStoreMock,
  removeUserDataMock,
  setSessionMock,
} = vi.hoisted(() => ({
  createClearSessionCookieHeaderMock: vi.fn(),
  createSessionCookieHeaderMock: vi.fn(),
  encodePayloadMock: vi.fn(),
  getAppOriginMock: vi.fn(),
  getBCAuthMock: vi.fn(),
  getBCVerifyMock: vi.fn(),
  getOrCreateCanvasPlanMock: vi.fn(),
  removeDataStoreMock: vi.fn(),
  removeUserDataMock: vi.fn(),
  setSessionMock: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  encodePayload: encodePayloadMock,
  getAppOrigin: getAppOriginMock,
  getBCAuth: getBCAuthMock,
  getBCVerify: getBCVerifyMock,
  removeDataStore: removeDataStoreMock,
  removeUserData: removeUserDataMock,
  setSession: setSessionMock,
}));

vi.mock('@/lib/plans', () => ({
  getOrCreateCanvasPlan: getOrCreateCanvasPlanMock,
}));

vi.mock('@arcane/embed/core', async () => ({
  ...await vi.importActual('@arcane/embed/core'),
  createClearSessionCookieHeader: createClearSessionCookieHeaderMock,
  createSessionCookieHeader: createSessionCookieHeaderMock,
}));

const appOrigin = 'https://canvas-v2.example.test';
const session = {
  channel_id: 3,
  context: 'stores/abc123',
  url: '/targets?kind=product',
  user: { id: 7 },
};

/** Creates a request path with deterministic URLSearchParams serialization. */
function makePath(path: string, params: Record<string, string> = {}) {
  const url = new URL(`http://localhost${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return `${url.pathname}${url.search}`;
}

/** Builds a fresh Canvas V2 app for auth route tests. */
function request(path: string, init?: RequestInit) {
  return createApp({ clientDistDir: '/tmp/canvas-v2-auth-tests' }).request(path, init);
}

describe('Canvas V2 auth routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAppOriginMock.mockReturnValue(appOrigin);
    encodePayloadMock.mockReturnValue('encoded-session');
    createSessionCookieHeaderMock.mockReturnValue('bc_app_session=encoded-session; Path=/');
    createClearSessionCookieHeaderMock.mockReturnValue('bc_app_session=; Max-Age=0; Path=/');
    setSessionMock.mockResolvedValue(undefined);
  });

  it('handles BigCommerce install callbacks and redirects to the app root', async () => {
    getBCAuthMock.mockResolvedValue(session);

    const response = await request(makePath('/api/auth', {
      code: 'oauth-code',
      context: 'stores/abc123',
      scope: 'store_v2_products',
    }));

    expect(getBCAuthMock).toHaveBeenCalledWith({
      code: 'oauth-code',
      context: 'stores/abc123',
      scope: 'store_v2_products',
    });
    expect(setSessionMock).toHaveBeenCalledWith(session);
    expect(createSessionCookieHeaderMock).toHaveBeenCalledWith('encoded-session');
    expect(response.status).toBe(302);
    expect(response.headers.get('set-cookie')).toContain('bc_app_session=encoded-session');
    expect(response.headers.get('location')).toBe(`${appOrigin}/?context=store%2Fabc123`);
  });

  it('handles app-load callbacks, creates the plan row, and preserves target URL plus channel', async () => {
    getBCVerifyMock.mockResolvedValue(session);
    getOrCreateCanvasPlanMock.mockResolvedValue({ storeHash: 'abc123', tier: 'free' });

    const response = await request(makePath('/api/load', { signed_payload_jwt: 'jwt.abc' }));
    const location = response.headers.get('location') ?? '';

    expect(getBCVerifyMock).toHaveBeenCalledWith({ signed_payload_jwt: 'jwt.abc' });
    expect(setSessionMock).toHaveBeenCalledWith(session);
    expect(getOrCreateCanvasPlanMock).toHaveBeenCalledWith('abc123');
    expect(response.status).toBe(302);
    expect(location).toContain('/targets?');
    expect(location).toContain('kind=product');
    expect(location).toContain('context=store%2Fabc123');
    expect(location).toContain('channel=3');
  });

  it('continues load redirect when default plan creation fails', async () => {
    getBCVerifyMock.mockResolvedValue(session);
    getOrCreateCanvasPlanMock.mockRejectedValue(new Error('database unavailable'));

    const response = await request(makePath('/api/load', { signed_payload_jwt: 'jwt.abc' }));

    expect(response.status).toBe(302);
    expect(response.headers.get('set-cookie')).toContain('bc_app_session=encoded-session');
  });

  it('revokes store data on uninstall and clears the embedded session cookie', async () => {
    getBCVerifyMock.mockResolvedValue(session);
    removeDataStoreMock.mockResolvedValue(undefined);

    const response = await request(makePath('/api/uninstall', { signed_payload_jwt: 'jwt.abc' }));

    expect(removeDataStoreMock).toHaveBeenCalledWith(session);
    expect(createClearSessionCookieHeaderMock).toHaveBeenCalled();
    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toContain('bc_app_session=');
  });

  it('removes one BigCommerce user without uninstalling the store', async () => {
    getBCVerifyMock.mockResolvedValue(session);
    removeUserDataMock.mockResolvedValue(undefined);

    const response = await request(makePath('/api/removeUser', { signed_payload_jwt: 'jwt.abc' }));

    expect(removeUserDataMock).toHaveBeenCalledWith(session);
    expect(response.status).toBe(200);
  });

  it('returns auth errors from signed payload verification', async () => {
    getBCVerifyMock.mockRejectedValue(Object.assign(new Error('Unauthorized'), { status: 401 }));

    const response = await request('/api/load');
    const body = await response.json() as { message: string };

    expect(response.status).toBe(401);
    expect(body).toEqual({ message: 'Unauthorized' });
  });
});
