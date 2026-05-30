import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '@/src/server/app';

const { getBCVerifyMock, syncPlanFromWebhookPayloadMock } = vi.hoisted(() => ({
    getBCVerifyMock: vi.fn(),
    syncPlanFromWebhookPayloadMock: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
    getBCVerify: getBCVerifyMock,
    encodePayload: vi.fn(),
    getAppOrigin: vi.fn(),
    getBCAuth: vi.fn(),
    getSessionFromRequest: vi.fn(),
    logoutUser: vi.fn(),
    removeDataStore: vi.fn(),
    removeUserData: vi.fn(),
    setSession: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
    abandonBillingChange: vi.fn(),
    completeBillingChange: vi.fn(),
    createBillingChange: vi.fn(),
    failBillingChange: vi.fn(),
    getBillingChangeByNonce: vi.fn(),
    getOrCreatePlan: vi.fn(),
    getPendingBillingChangeForStore: vi.fn().mockResolvedValue(null),
    getStoreBillingIdentity: vi.fn(),
    lockFreeChannel: vi.fn(),
    markBillingChangeCheckout: vi.fn(),
    updatePlanBillingState: vi.fn(),
}));

vi.mock('@/lib/events', () => ({ recordEvent: vi.fn() }));

vi.mock('@/lib/platform', () => ({
    syncPlatformInstall: vi.fn(),
    syncPlatformUninstall: vi.fn(),
}));

vi.mock('@/lib/security', () => ({
    clearSessionCookie: vi.fn(),
    hasTrustedAppOrigin: vi.fn(),
    setSessionCookie: vi.fn(),
}));

vi.mock('@arcane/embed/core', async () => ({
    ...await vi.importActual('@arcane/embed/core'),
    createClearSessionCookieHeader: vi.fn(),
    createSessionCookieHeader: vi.fn(),
    hasTrustedAppOrigin: vi.fn(),
}));

vi.mock('@/lib/services/billing/store-info', () => ({
    ensureMerchantAccountUuid: vi.fn(),
}));

vi.mock('@/lib/services/billing/reconcile', () => ({
    selectActiveSubscription: vi.fn(),
    syncPlanFromSubscription: vi.fn(),
    syncPlanFromWebhookPayload: syncPlanFromWebhookPayloadMock,
}));

const makeRequest = (body: unknown) =>
    createApp({ appSlug: 'widgets' }).request('/api/billing/webhook', {
        body: JSON.stringify(body),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
    });

describe('billing webhook route', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.stubEnv('BC_PLAN_ID_PRO', 'pro-plan-123');
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
    });

    it('normalizes webhook payloads before syncing plan state', async () => {
        getBCVerifyMock.mockReturnValue({
            store_hash: 'abc123',
            data: {
                subscription: {
                    channel_count: 2,
                    current_period_end: '2026-05-16T00:00:00.000Z',
                    id: 'sub-1',
                    plan_id: 'pro-plan-123',
                    status: 'PAST_DUE',
                    trial_ends_at: '2026-04-20T00:00:00.000Z',
                },
            },
        });
        syncPlanFromWebhookPayloadMock.mockResolvedValue({ storeHash: 'abc123' });

        const response = await makeRequest({ signed_payload_jwt: 'signed-jwt' });

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({ received: true });
        expect(getBCVerifyMock).toHaveBeenCalledWith({ signed_payload_jwt: 'signed-jwt' });
        expect(syncPlanFromWebhookPayloadMock).toHaveBeenCalledWith('abc123', {
            billingStatus: 'past_due',
            channelCount: 2,
            currentPeriodEnd: new Date('2026-05-16T00:00:00.000Z'),
            subscriptionId: 'sub-1',
            tier: 'pro',
            trialEndsAt: new Date('2026-04-20T00:00:00.000Z'),
        });
    });

    it('returns 400 when the signed payload is missing', async () => {
        const response = await makeRequest({});

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toEqual({
            message: 'signed_payload_jwt is required.',
        });
        expect(getBCVerifyMock).not.toHaveBeenCalled();
        expect(syncPlanFromWebhookPayloadMock).not.toHaveBeenCalled();
    });
});
