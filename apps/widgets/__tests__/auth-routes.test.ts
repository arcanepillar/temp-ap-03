import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '@/src/server/app';
import { createHttpError } from '@/lib/http-core';

const {
    clearSessionCookieMock,
    createClearSessionCookieHeaderMock,
    createSessionCookieHeaderMock,
    encodePayloadMock,
    getAppOriginMock,
    getBCAuthMock,
    getBCVerifyMock,
    getOrCreatePlanMock,
    getSessionMock,
    hasTrustedAppOriginMock,
    logoutUserMock,
    removeDataStoreMock,
    removeUserDataMock,
    setSessionCookieMock,
    setSessionMock,
    syncPlatformInstallMock,
    syncPlatformUninstallMock,
} = vi.hoisted(() => ({
    clearSessionCookieMock: vi.fn(),
    createClearSessionCookieHeaderMock: vi.fn(),
    createSessionCookieHeaderMock: vi.fn(),
    encodePayloadMock: vi.fn(),
    getAppOriginMock: vi.fn(),
    getBCAuthMock: vi.fn(),
    getBCVerifyMock: vi.fn(),
    getOrCreatePlanMock: vi.fn(),
    getSessionMock: vi.fn(),
    hasTrustedAppOriginMock: vi.fn(),
    logoutUserMock: vi.fn(),
    removeDataStoreMock: vi.fn(),
    removeUserDataMock: vi.fn(),
    setSessionCookieMock: vi.fn(),
    setSessionMock: vi.fn(),
    syncPlatformInstallMock: vi.fn(),
    syncPlatformUninstallMock: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
    encodePayload: encodePayloadMock,
    getAppOrigin: getAppOriginMock,
    getBCAuth: getBCAuthMock,
    getBCVerify: getBCVerifyMock,
    getSessionFromRequest: getSessionMock,
    logoutUser: logoutUserMock,
    removeDataStore: removeDataStoreMock,
    removeUserData: removeUserDataMock,
    setSession: setSessionMock,
}));

vi.mock('@/lib/db', () => ({
    abandonBillingChange: vi.fn(),
    completeBillingChange: vi.fn(),
    createBillingChange: vi.fn(),
    failBillingChange: vi.fn(),
    getBillingChangeByNonce: vi.fn(),
    getOrCreatePlan: getOrCreatePlanMock,
    getPendingBillingChangeForStore: vi.fn().mockResolvedValue(null),
    getStoreBillingIdentity: vi.fn(),
    lockFreeChannel: vi.fn(),
    markBillingChangeCheckout: vi.fn(),
    updatePlanBillingState: vi.fn(),
}));

vi.mock('@/lib/platform', () => ({
    syncPlatformInstall: syncPlatformInstallMock,
    syncPlatformUninstall: syncPlatformUninstallMock,
}));

vi.mock('@/lib/security', () => ({
    clearSessionCookie: clearSessionCookieMock,
    hasTrustedAppOrigin: hasTrustedAppOriginMock,
    setSessionCookie: setSessionCookieMock,
}));

vi.mock('@arcane/embed/core', async () => ({
    ...await vi.importActual('@arcane/embed/core'),
    createClearSessionCookieHeader: createClearSessionCookieHeaderMock,
    createSessionCookieHeader: createSessionCookieHeaderMock,
    hasTrustedAppOrigin: hasTrustedAppOriginMock,
}));

vi.mock('@/lib/events', () => ({ recordEvent: vi.fn() }));

const APP_ORIGIN = 'https://app.example.test';
const SESSION = { context: 'store/abc123' };

const makePath = (path: string, params: Record<string, string> = {}) => {
    const url = new URL(`http://localhost${path}`);
    for (const [k, v] of Object.entries(params)) {
        url.searchParams.set(k, v);
    }
    return `${url.pathname}${url.search}`;
};

const request = (path: string, init?: RequestInit) =>
    createApp({ appSlug: 'widgets' }).request(path, init);

describe('auth route handlers', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        getAppOriginMock.mockReturnValue(APP_ORIGIN);
        encodePayloadMock.mockReturnValue('encoded-context');
        createSessionCookieHeaderMock.mockReturnValue('bc_app_session=encoded-context; Path=/');
        createClearSessionCookieHeaderMock.mockReturnValue('bc_app_session=; Max-Age=0; Path=/');
    });

    describe('GET /api/auth — install callback', () => {
        it('verifies install, persists session, sets cookie, and redirects', async () => {
            getBCAuthMock.mockResolvedValue(SESSION);
            setSessionMock.mockResolvedValue(undefined);

            const res = await request(makePath('/api/auth', {
                code: 'abc',
                scope: 'store_v2_products',
                context: 'stores/abc123',
            }));

            expect(getBCAuthMock).toHaveBeenCalledWith({
                code: 'abc',
                scope: 'store_v2_products',
                context: 'stores/abc123',
            });
            expect(setSessionMock).toHaveBeenCalledWith(SESSION);
            expect(syncPlatformInstallMock).toHaveBeenCalledWith(SESSION, 'install');
            expect(encodePayloadMock).toHaveBeenCalledWith(SESSION);
            expect(createSessionCookieHeaderMock).toHaveBeenCalledWith('encoded-context');
            expect(res.headers.get('set-cookie')).toContain('bc_app_session=encoded-context');
            expect(res.status).toBe(302);
            expect(res.headers.get('location')).toContain('context=store%2Fabc123');
        });

        it('redirects to app root without context param when storeHash is empty', async () => {
            getBCAuthMock.mockResolvedValue({ context: '' });
            setSessionMock.mockResolvedValue(undefined);

            const res = await request('/api/auth');

            expect(res.status).toBe(302);
            expect(res.headers.get('location')).not.toContain('context=');
        });

        it('returns an error response when getBCAuth throws', async () => {
            getBCAuthMock.mockRejectedValue(createHttpError(401, 'Unauthorized'));

            const res = await request('/api/auth');
            const body = await res.json();

            expect(res.status).toBe(401);
            expect(body).toMatchObject({ message: 'Unauthorized' });
            expect(setSessionMock).not.toHaveBeenCalled();
        });

        it('returns 500 for unexpected errors without leaking internals', async () => {
            getBCAuthMock.mockRejectedValue(new Error('DB connection failed'));

            const res = await request('/api/auth');
            const body = await res.json();

            expect(res.status).toBe(500);
            expect(body.message).not.toContain('DB connection failed');
        });
    });

    describe('GET /api/load — app-load callback', () => {
        beforeEach(() => {
            getBCVerifyMock.mockResolvedValue(SESSION);
            setSessionMock.mockResolvedValue(undefined);
            getOrCreatePlanMock.mockResolvedValue({ tier: 'free' });
        });

        it('verifies payload, persists session, creates plan, sets cookie, and redirects', async () => {
            const res = await request(makePath('/api/load', { signed_payload: 'jwt.abc' }));

            expect(getBCVerifyMock).toHaveBeenCalledWith({ signed_payload: 'jwt.abc' });
            expect(setSessionMock).toHaveBeenCalledWith(SESSION);
            expect(syncPlatformInstallMock).toHaveBeenCalledWith(SESSION, 'load');
            expect(getOrCreatePlanMock).toHaveBeenCalledWith('abc123');
            expect(createSessionCookieHeaderMock).toHaveBeenCalledWith('encoded-context');
            expect(res.headers.get('set-cookie')).toContain('bc_app_session=encoded-context');
            expect(res.status).toBe(302);
            expect(res.headers.get('location')).toContain('context=store%2Fabc123');
        });

        it('preserves the session.url path in the redirect target', async () => {
            getBCVerifyMock.mockResolvedValue({ ...SESSION, url: '/billing' });

            const res = await request(makePath('/api/load', { signed_payload: 'jwt.abc' }));

            expect(res.status).toBe(302);
            expect(res.headers.get('location')).toContain('/billing');
            expect(res.headers.get('location')).toContain('context=store%2Fabc123');
        });

        it('still redirects when plan row creation fails (non-fatal)', async () => {
            getOrCreatePlanMock.mockRejectedValue(new Error('DB down'));

            const res = await request(makePath('/api/load', { signed_payload: 'jwt.abc' }));

            expect(res.status).toBe(302);
            expect(createSessionCookieHeaderMock).toHaveBeenCalled();
        });

        it('skips plan creation when storeHash is empty', async () => {
            getBCVerifyMock.mockResolvedValue({ context: '' });

            const res = await request(makePath('/api/load', { signed_payload: 'jwt.abc' }));

            expect(getOrCreatePlanMock).not.toHaveBeenCalled();
            expect(res.status).toBe(302);
        });

        it('returns an error response when getBCVerify throws', async () => {
            getBCVerifyMock.mockRejectedValue(createHttpError(401, 'Unauthorized'));

            const res = await request('/api/load');
            const body = await res.json();

            expect(res.status).toBe(401);
            expect(body).toMatchObject({ message: 'Unauthorized' });
        });
    });

    describe('POST /api/logout', () => {
        it('logs out, clears the session cookie, and returns 204', async () => {
            hasTrustedAppOriginMock.mockReturnValue(true);
            getSessionMock.mockResolvedValue({ storeHash: 'abc123', userId: 7 });
            logoutUserMock.mockResolvedValue(undefined);

            const res = await request('/api/logout', { method: 'POST' });

            expect(getSessionMock).toHaveBeenCalled();
            expect(logoutUserMock).toHaveBeenCalledWith({ storeHash: 'abc123', userId: 7 });
            expect(createClearSessionCookieHeaderMock).toHaveBeenCalled();
            expect(res.headers.get('set-cookie')).toContain('bc_app_session=');
            expect(res.status).toBe(204);
        });

        it('returns 403 without calling logout when origin is not trusted', async () => {
            hasTrustedAppOriginMock.mockReturnValue(false);

            const res = await request('/api/logout', { method: 'POST' });
            const body = await res.json();

            expect(logoutUserMock).not.toHaveBeenCalled();
            expect(clearSessionCookieMock).not.toHaveBeenCalled();
            expect(res.status).toBe(403);
            expect(body).toMatchObject({ message: 'Forbidden' });
        });

        it('returns an error response when getSession throws', async () => {
            hasTrustedAppOriginMock.mockReturnValue(true);
            getSessionMock.mockRejectedValue(createHttpError(401, 'Unauthorized'));

            const res = await request('/api/logout', { method: 'POST' });
            const body = await res.json();

            expect(res.status).toBe(401);
            expect(body).toMatchObject({ message: 'Unauthorized' });
        });
    });

    describe('GET /api/uninstall', () => {
        it('removes store data and returns 200', async () => {
            getBCVerifyMock.mockResolvedValue(SESSION);
            removeDataStoreMock.mockResolvedValue(undefined);

            const res = await request(makePath('/api/uninstall', { signed_payload: 'jwt.abc' }));

            expect(getBCVerifyMock).toHaveBeenCalledWith({ signed_payload: 'jwt.abc' });
            expect(removeDataStoreMock).toHaveBeenCalledWith(SESSION);
            expect(syncPlatformUninstallMock).toHaveBeenCalledWith(SESSION);
            expect(res.status).toBe(200);
        });

        it('still returns 200 when optional Platform uninstall sync fails', async () => {
            getBCVerifyMock.mockResolvedValue(SESSION);
            removeDataStoreMock.mockResolvedValue(undefined);
            syncPlatformUninstallMock.mockRejectedValue(new Error('Platform unavailable'));

            const res = await request(makePath('/api/uninstall', { signed_payload: 'jwt.abc' }));

            expect(removeDataStoreMock).toHaveBeenCalledWith(SESSION);
            expect(syncPlatformUninstallMock).toHaveBeenCalledWith(SESSION);
            expect(res.status).toBe(200);
        });

        it('returns an error response when payload verification fails', async () => {
            getBCVerifyMock.mockRejectedValue(createHttpError(401, 'Unauthorized'));

            const res = await request('/api/uninstall');
            const body = await res.json();

            expect(removeDataStoreMock).not.toHaveBeenCalled();
            expect(res.status).toBe(401);
            expect(body).toMatchObject({ message: 'Unauthorized' });
        });
    });

    describe('GET /api/removeUser', () => {
        it('removes user data and returns 200', async () => {
            getBCVerifyMock.mockResolvedValue(SESSION);
            removeUserDataMock.mockResolvedValue(undefined);

            const res = await request(makePath('/api/removeUser', { signed_payload: 'jwt.abc' }));

            expect(getBCVerifyMock).toHaveBeenCalledWith({ signed_payload: 'jwt.abc' });
            expect(removeUserDataMock).toHaveBeenCalledWith(SESSION);
            expect(res.status).toBe(200);
        });

        it('returns an error response when payload verification fails', async () => {
            getBCVerifyMock.mockRejectedValue(createHttpError(403, 'Forbidden'));

            const res = await request('/api/removeUser');
            const body = await res.json();

            expect(removeUserDataMock).not.toHaveBeenCalled();
            expect(res.status).toBe(403);
            expect(body).toMatchObject({ message: 'Forbidden' });
        });
    });
});
