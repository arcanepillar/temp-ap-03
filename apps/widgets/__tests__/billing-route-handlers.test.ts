import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '@/src/server/app';
import { createHttpError } from '@/lib/http-core';

const {
    abandonBillingChangeMock,
    cancelSubscriptionMock,
    completeBillingChangeMock,
    createBillingChangeMock,
    createCheckoutMock,
    ensureMerchantAccountUuidMock,
    failBillingChangeMock,
    getAppOriginMock,
    getBillingChangeByNonceMock,
    getOrCreatePlanMock,
    getPendingBillingChangeForStoreMock,
    getSessionMock,
    getStoreBillingIdentityMock,
    listSubscriptionsByStoreMock,
    markBillingChangeCheckoutMock,
    randomUUIDMock,
    selectActiveSubscriptionMock,
    syncPlanFromSubscriptionMock,
    updatePlanBillingStateMock,
} = vi.hoisted(() => ({
    abandonBillingChangeMock: vi.fn(),
    cancelSubscriptionMock: vi.fn(),
    completeBillingChangeMock: vi.fn(),
    createBillingChangeMock: vi.fn(),
    createCheckoutMock: vi.fn(),
    ensureMerchantAccountUuidMock: vi.fn(),
    failBillingChangeMock: vi.fn(),
    getAppOriginMock: vi.fn(),
    getBillingChangeByNonceMock: vi.fn(),
    getOrCreatePlanMock: vi.fn(),
    getPendingBillingChangeForStoreMock: vi.fn(),
    getSessionMock: vi.fn(),
    getStoreBillingIdentityMock: vi.fn(),
    listSubscriptionsByStoreMock: vi.fn(),
    markBillingChangeCheckoutMock: vi.fn(),
    randomUUIDMock: vi.fn(),
    selectActiveSubscriptionMock: vi.fn(),
    syncPlanFromSubscriptionMock: vi.fn(),
    updatePlanBillingStateMock: vi.fn(),
}));

vi.mock('node:crypto', () => ({
    randomUUID: randomUUIDMock,
}));

vi.mock('@/lib/auth', () => ({
    getAppOrigin: getAppOriginMock,
    getBCVerify: vi.fn(),
    getSessionFromRequest: getSessionMock,
}));

vi.mock('@/lib/db', () => ({
    abandonBillingChange: abandonBillingChangeMock,
    completeBillingChange: completeBillingChangeMock,
    createBillingChange: createBillingChangeMock,
    failBillingChange: failBillingChangeMock,
    getBillingChangeByNonce: getBillingChangeByNonceMock,
    getOrCreatePlan: getOrCreatePlanMock,
    getPendingBillingChangeForStore: getPendingBillingChangeForStoreMock,
    getStoreBillingIdentity: getStoreBillingIdentityMock,
    lockFreeChannel: vi.fn(),
    markBillingChangeCheckout: markBillingChangeCheckoutMock,
    updatePlanBillingState: updatePlanBillingStateMock,
}));

vi.mock('@/lib/services/billing/bigcommerce', () => ({
    bigcommerceBillingClient: {
        cancelSubscription: cancelSubscriptionMock,
        createCheckout: createCheckoutMock,
        listSubscriptionsByStore: listSubscriptionsByStoreMock,
    },
}));

vi.mock('@/lib/services/billing/reconcile', () => ({
    selectActiveSubscription: selectActiveSubscriptionMock,
    syncPlanFromSubscription: syncPlanFromSubscriptionMock,
}));

vi.mock('@/lib/services/billing/store-info', () => ({
    ensureMerchantAccountUuid: ensureMerchantAccountUuidMock,
}));

vi.mock('@/lib/events', () => ({ recordEvent: vi.fn() }));

const makeJsonPostRequest = (body?: unknown) =>
    ({
        body: body === undefined ? undefined : JSON.stringify(body),
        headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
        method: 'POST',
    }) satisfies RequestInit;

const request = (path: string, init?: RequestInit) =>
    createApp({ appSlug: 'widgets' }).request(path, init);

const requestPath = (request: Request) => {
    const url = new URL(request.url);
    return `${url.pathname}${url.search}`;
};

const applyScheduledChangePost = (init: RequestInit) =>
    request('/api/billing/apply-scheduled-change', init);
const cancelPost = (init: RequestInit) => request('/api/billing/cancel', init);
const clearPendingCheckoutPost = (init: RequestInit) =>
    request('/api/billing/clear-pending-checkout', init);
const checkoutPost = (init: RequestInit) => request('/api/billing/checkout', init);
const scheduleChangePost = (init: RequestInit) => request('/api/billing/schedule-change', init);
const billingReturnGet = (request: Request) => createApp({ appSlug: 'widgets' }).request(requestPath(request));
const upgradeGet = (request: Request) => createApp({ appSlug: 'widgets' }).request(requestPath(request));

describe('billing route handlers', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(console, 'error').mockImplementation(() => undefined);

        randomUUIDMock.mockReturnValue('nonce-123');
        getAppOriginMock.mockReturnValue('https://app.example.test');
        getSessionMock.mockResolvedValue({
            accessToken: 'access-token',
            storeHash: 'abc123',
        });
        getOrCreatePlanMock.mockResolvedValue({
            activatedChannelIds: [1],
            channelCount: 1,
            subscriptionId: 'sub-1',
            tier: 'starter',
        });
        getPendingBillingChangeForStoreMock.mockResolvedValue(null);
        getStoreBillingIdentityMock.mockResolvedValue({
            subscriptionId: 'sub-1',
        });
        ensureMerchantAccountUuidMock.mockResolvedValue('merchant-uuid');
        createBillingChangeMock.mockResolvedValue({ id: 11 });
        failBillingChangeMock.mockResolvedValue({ id: 11, status: 'failed' });
        createCheckoutMock.mockResolvedValue({
            checkoutId: 'checkout-1',
            checkoutUrl: 'https://billing.example.test/checkout-1',
            status: 'PENDING',
            subscriptionId: 'sub-1',
        });
        listSubscriptionsByStoreMock.mockResolvedValue([]);
        selectActiveSubscriptionMock.mockReturnValue({
            currentPeriodEnd: '2026-05-16T00:00:00.000Z',
            id: 'sub-1',
            status: 'ACTIVE',
        });
        cancelSubscriptionMock.mockResolvedValue({
            cancelledAt: '2099-01-01T00:00:00.000Z',
            subscriptionId: 'sub-1',
        });
        getBillingChangeByNonceMock.mockResolvedValue({
            id: 55,
            storeHash: 'abc123',
            status: 'pending_checkout',
            targetChannelIds: [1, 3004],
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('DIAGNOSTIC: dynamic import from billing-routes is mocked', async () => {
        // Verify that the dynamic import of @/lib/db inside billing-routes.ts returns the mock
        const mod = await import('@/lib/db');
        expect(mod.getOrCreatePlan).toBe(getOrCreatePlanMock);
    });

    it('creates an immediate checkout for upgrades', async () => {
        getOrCreatePlanMock.mockResolvedValue({
            activatedChannelIds: [1],
            channelCount: 1,
            subscriptionId: 'sub-1',
            tier: 'starter',
        });

        const response = await checkoutPost(makeJsonPostRequest({
            channelIds: [3004, 1, 3004],
            tier: 'pro',
        }) as never);

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({
            changeId: 11,
            checkoutId: 'checkout-1',
            checkoutUrl: 'https://billing.example.test/checkout-1',
            kind: 'upgrade',
        });
        expect(createBillingChangeMock).toHaveBeenCalledWith({
            billingInterval: 'MONTH',
            currencyCode: 'USD',
            kind: 'upgrade',
            quotedAmount: 73.5,
            redirectNonce: 'nonce-123',
            status: 'pending_checkout',
            storeHash: 'abc123',
            targetChannelIds: [1, 3004],
            targetSubscriptionId: 'sub-1',
            targetTier: 'pro',
        });
        expect(createCheckoutMock).toHaveBeenCalledWith({
            accountId: 'merchant-uuid',
            currencyCode: 'USD',
            description: 'pro plan for 2 channels',
            interval: 'MONTH',
            price: 73.5,
            productLevel: 'pro',
            redirectUrl: 'https://app.example.test/api/billing/return?nonce=nonce-123',
            scopeId: 'abc123',
            scopeType: 'STORE',
            subscriptionId: 'sub-1',
        });
        expect(markBillingChangeCheckoutMock).toHaveBeenCalledWith(11, {
            checkoutId: 'checkout-1',
            checkoutUrl: 'https://billing.example.test/checkout-1',
            status: 'PENDING',
            subscriptionId: 'sub-1',
        });
    });

    it('rejects checkout when another billing checkout is already pending', async () => {
        getPendingBillingChangeForStoreMock.mockResolvedValue({
            id: 99,
            status: 'pending_checkout',
        });

        const response = await checkoutPost(makeJsonPostRequest({
            channelIds: [1],
            tier: 'pro',
        }) as never);

        expect(response.status).toBe(409);
        await expect(response.json()).resolves.toEqual({
            message: 'A billing checkout is already pending for this store.',
        });
        expect(createCheckoutMock).not.toHaveBeenCalled();
    });

    it('marks the billing change as failed when checkout creation errors', async () => {
        createCheckoutMock.mockRejectedValue(createHttpError(422, 'Scope does not belong to account.'));

        const response = await checkoutPost(makeJsonPostRequest({
            channelIds: [1],
            tier: 'pro',
        }) as never);

        expect(response.status).toBe(422);
        await expect(response.json()).resolves.toEqual({
            message: 'Scope does not belong to account.',
        });
        expect(failBillingChangeMock).toHaveBeenCalledWith(11, 'Scope does not belong to account.');
    });

    it('stores a period-end downgrade request', async () => {
        getOrCreatePlanMock.mockResolvedValue({
            activatedChannelIds: [1, 3004],
            channelCount: 2,
            subscriptionId: 'sub-1',
            tier: 'pro',
        });

        const response = await scheduleChangePost(makeJsonPostRequest({
            channelIds: [1],
            tier: 'starter',
        }) as never);

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({
            changeId: 11,
            effectiveAt: '2026-05-16T00:00:00.000Z',
            kind: 'downgrade',
        });
        expect(syncPlanFromSubscriptionMock).toHaveBeenCalledWith('abc123', {
            currentPeriodEnd: '2026-05-16T00:00:00.000Z',
            id: 'sub-1',
            status: 'ACTIVE',
        });
        expect(createBillingChangeMock).toHaveBeenCalledWith({
            billingInterval: 'MONTH',
            currencyCode: 'USD',
            effectiveAt: new Date('2026-05-16T00:00:00.000Z'),
            kind: 'downgrade',
            quotedAmount: 19,
            redirectNonce: 'nonce-123',
            status: 'pending_effective_date',
            storeHash: 'abc123',
            targetChannelIds: [1],
            targetSubscriptionId: 'sub-1',
            targetTier: 'starter',
        });
        expect(updatePlanBillingStateMock).toHaveBeenCalledWith('abc123', {
            currentPeriodEnd: new Date('2026-05-16T00:00:00.000Z'),
        });
    });

    it('rejects schedule-change requests that are not downgrades or channel removals', async () => {
        const response = await scheduleChangePost(makeJsonPostRequest({
            channelIds: [1],
            tier: 'pro',
        }) as never);

        expect(response.status).toBe(409);
        await expect(response.json()).resolves.toEqual({
            message: 'Only downgrades and channel removals can be scheduled.',
        });
        expect(listSubscriptionsByStoreMock).not.toHaveBeenCalled();
    });

    it('starts the stored checkout once a scheduled change is due', async () => {
        getPendingBillingChangeForStoreMock.mockResolvedValue({
            effectiveAt: new Date('2026-04-01T00:00:00.000Z'),
            id: 22,
            kind: 'downgrade',
            redirectNonce: 'nonce-due',
            status: 'pending_effective_date',
            targetChannelIds: [1],
            targetSubscriptionId: null,
            targetTier: 'starter',
        });

        const response = await applyScheduledChangePost(makeJsonPostRequest() as never);

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({
            changeId: 22,
            checkoutId: 'checkout-1',
            checkoutUrl: 'https://billing.example.test/checkout-1',
            kind: 'downgrade',
        });
        expect(createCheckoutMock).toHaveBeenCalledWith({
            accountId: 'merchant-uuid',
            currencyCode: 'USD',
            description: 'starter plan for 1 channel',
            interval: 'MONTH',
            price: 19,
            productLevel: 'starter',
            redirectUrl: 'https://app.example.test/api/billing/return?nonce=nonce-due',
            scopeId: 'abc123',
            scopeType: 'STORE',
            subscriptionId: 'sub-1',
        });
        expect(markBillingChangeCheckoutMock).toHaveBeenCalledWith(22, {
            checkoutId: 'checkout-1',
            checkoutUrl: 'https://billing.example.test/checkout-1',
            status: 'PENDING',
            subscriptionId: 'sub-1',
        });
    });

    it('rejects scheduled changes that are not due yet', async () => {
        getPendingBillingChangeForStoreMock.mockResolvedValue({
            effectiveAt: new Date('2099-01-01T00:00:00.000Z'),
            id: 22,
            kind: 'downgrade',
            redirectNonce: 'nonce-future',
            status: 'pending_effective_date',
            targetChannelIds: [1],
            targetSubscriptionId: 'sub-1',
            targetTier: 'starter',
        });

        const response = await applyScheduledChangePost(makeJsonPostRequest() as never);

        expect(response.status).toBe(409);
        await expect(response.json()).resolves.toEqual({
            message: 'This scheduled billing change is not due yet.',
        });
        expect(createCheckoutMock).not.toHaveBeenCalled();
    });

    it('allows a stalled pending checkout to be cleared manually', async () => {
        getPendingBillingChangeForStoreMock.mockResolvedValue({
            id: 88,
            status: 'pending_checkout',
        });

        const response = await clearPendingCheckoutPost(makeJsonPostRequest() as never);

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({
            changeId: 88,
            cleared: true,
        });
        expect(abandonBillingChangeMock).toHaveBeenCalledWith(
            88,
            'Cleared manually by merchant after a stalled checkout.',
        );
    });

    it('treats cancellation on an already-free store as a no-op', async () => {
        getOrCreatePlanMock.mockResolvedValue({
            activatedChannelIds: [],
            channelCount: 1,
            subscriptionId: null,
            tier: 'free',
        });

        const response = await cancelPost(makeJsonPostRequest() as never);

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({
            alreadyFree: true,
            cancelled: false,
            subscriptionId: null,
        });
        expect(cancelSubscriptionMock).not.toHaveBeenCalled();
        expect(createBillingChangeMock).not.toHaveBeenCalled();
        expect(updatePlanBillingStateMock).not.toHaveBeenCalled();
    });

    it('schedules cancellation at period end when BigCommerce returns a future date', async () => {
        getOrCreatePlanMock.mockResolvedValue({
            subscriptionId: 'sub-1',
        });
        createBillingChangeMock.mockResolvedValue({ id: 33 });

        const response = await cancelPost(makeJsonPostRequest() as never);

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({
            cancelledAt: '2099-01-01T00:00:00.000Z',
            subscriptionId: 'sub-1',
        });
        expect(createBillingChangeMock).toHaveBeenCalledWith({
            effectiveAt: new Date('2099-01-01T00:00:00.000Z'),
            kind: 'cancel',
            quotedAmount: 0,
            redirectNonce: 'nonce-123',
            status: 'pending_effective_date',
            storeHash: 'abc123',
            targetChannelIds: [],
            targetSubscriptionId: 'sub-1',
            targetTier: 'free',
        });
        expect(updatePlanBillingStateMock).toHaveBeenCalledWith('abc123', {
            cancelScheduledAt: new Date('2099-01-01T00:00:00.000Z'),
            currentPeriodEnd: new Date('2099-01-01T00:00:00.000Z'),
        });
        expect(completeBillingChangeMock).not.toHaveBeenCalled();
    });

    it('immediately resets the plan when cancellation takes effect now', async () => {
        getOrCreatePlanMock.mockResolvedValue({
            subscriptionId: 'sub-1',
        });
        cancelSubscriptionMock.mockResolvedValue({
            cancelledAt: '2020-01-01T00:00:00.000Z',
            subscriptionId: 'sub-1',
        });
        createBillingChangeMock.mockResolvedValue({ id: 44 });

        const response = await cancelPost(makeJsonPostRequest() as never);

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({
            cancelledAt: '2020-01-01T00:00:00.000Z',
            subscriptionId: 'sub-1',
        });
        expect(updatePlanBillingStateMock).toHaveBeenCalledWith('abc123', {
            activatedChannelIds: [],
            billingStatus: 'cancelled',
            cancelScheduledAt: null,
            channelCount: 1,
            currentPeriodEnd: new Date('2020-01-01T00:00:00.000Z'),
            subscriptionId: 'sub-1',
            tier: 'free',
        });
        expect(completeBillingChangeMock).toHaveBeenCalledWith(44);
    });

    it('promotes the checkout to the active plan on successful return', async () => {
        selectActiveSubscriptionMock.mockReturnValue({
            id: 'sub-1',
            status: 'ACTIVE',
        });

        const response = await billingReturnGet(new Request(
            'http://localhost/api/billing/return?nonce=nonce-123',
        ));

        expect(response.status).toBe(302);
        expect(response.headers.get('location')).toBe(
            'https://app.example.test/?billing=success&context=store%2Fabc123',
        );
        expect(syncPlanFromSubscriptionMock).toHaveBeenCalledWith('abc123', {
            id: 'sub-1',
            status: 'ACTIVE',
        }, {
            activatedChannelIds: [1, 3004],
        });
        expect(completeBillingChangeMock).toHaveBeenCalledWith(55);
    });

    it('treats trialing subscriptions as a successful checkout return', async () => {
        selectActiveSubscriptionMock.mockReturnValue({
            id: 'sub-1',
            status: 'TRIALING',
        });

        const response = await billingReturnGet(new Request(
            'http://localhost/api/billing/return?nonce=nonce-123',
        ));

        expect(response.status).toBe(302);
        expect(response.headers.get('location')).toBe(
            'https://app.example.test/?billing=success&context=store%2Fabc123',
        );
        expect(syncPlanFromSubscriptionMock).toHaveBeenCalledWith('abc123', {
            id: 'sub-1',
            status: 'TRIALING',
        }, {
            activatedChannelIds: [1, 3004],
        });
        expect(completeBillingChangeMock).toHaveBeenCalledWith(55);
    });

    it('abandons the checkout when no active subscription is found on return', async () => {
        selectActiveSubscriptionMock.mockReturnValue(null);

        const response = await billingReturnGet(new Request(
            'http://localhost/api/billing/return?nonce=nonce-123',
        ));

        expect(response.status).toBe(302);
        expect(response.headers.get('location')).toBe(
            'https://app.example.test/?billing=abandoned&context=store%2Fabc123',
        );
        expect(abandonBillingChangeMock).toHaveBeenCalledWith(
            55,
            'No active subscription was found when checkout returned.',
        );
        expect(completeBillingChangeMock).not.toHaveBeenCalled();
    });

    it('does not reapply a completed checkout when the return URL is replayed', async () => {
        getBillingChangeByNonceMock.mockResolvedValue({
            id: 55,
            storeHash: 'abc123',
            status: 'completed',
            targetChannelIds: [1, 3004],
        });

        const response = await billingReturnGet(new Request(
            'http://localhost/api/billing/return?nonce=nonce-123',
        ));

        expect(response.status).toBe(302);
        expect(response.headers.get('location')).toBe(
            'https://app.example.test/?billing=success&context=store%2Fabc123',
        );
        expect(listSubscriptionsByStoreMock).not.toHaveBeenCalled();
        expect(syncPlanFromSubscriptionMock).not.toHaveBeenCalled();
        expect(completeBillingChangeMock).not.toHaveBeenCalled();
    });

    it('redirects legacy upgrade links back into the billing page', async () => {
        const response = await upgradeGet(new Request(
            'http://localhost/api/billing/upgrade?context=store/abc123&tab=editor',
        ));

        expect(response.status).toBe(302);
        expect(response.headers.get('location')).toBe(
            'https://app.example.test/?context=store%2Fabc123&tab=editor&billing=legacy-upgrade',
        );
    });

    it('creates an initial-purchase checkout when the store has no active subscription', async () => {
        // Resume from cancelled: subscriptionId is null, tier is free, no active channels.
        getOrCreatePlanMock.mockResolvedValue({
            activatedChannelIds: [],
            channelCount: 1,
            subscriptionId: null,
            tier: 'free',
        });
        getStoreBillingIdentityMock.mockResolvedValue({ subscriptionId: null });

        const response = await checkoutPost(makeJsonPostRequest({
            channelIds: [1],
            tier: 'starter',
        }) as never);

        expect(response.status).toBe(200);
        const body = await response.json();
        expect(body.kind).toBe('initial_purchase');
        // No existing subscription — BC checkout must start a fresh subscription.
        expect(createCheckoutMock).toHaveBeenCalledWith(expect.objectContaining({
            subscriptionId: undefined,
        }));
    });

    it('rejects an immediate checkout when there is no billable plan change', async () => {
        // Plan already matches the requested tier and channels — no change needed.
        getOrCreatePlanMock.mockResolvedValue({
            activatedChannelIds: [1],
            channelCount: 1,
            subscriptionId: 'sub-1',
            tier: 'starter',
        });

        const response = await checkoutPost(makeJsonPostRequest({
            channelIds: [1],
            tier: 'starter',
        }) as never);

        expect(response.status).toBe(409);
        await expect(response.json()).resolves.toEqual({
            message: 'No billable plan change is required.',
        });
        expect(createCheckoutMock).not.toHaveBeenCalled();
    });

    it('rejects a downgrade submitted through the immediate checkout endpoint', async () => {
        getOrCreatePlanMock.mockResolvedValue({
            activatedChannelIds: [1, 3004],
            channelCount: 2,
            subscriptionId: 'sub-1',
            tier: 'pro',
        });

        const response = await checkoutPost(makeJsonPostRequest({
            channelIds: [1],
            tier: 'starter',
        }) as never);

        expect(response.status).toBe(409);
        await expect(response.json()).resolves.toEqual({
            message: 'Use /api/billing/schedule-change for downgrades or channel removals.',
        });
        expect(createCheckoutMock).not.toHaveBeenCalled();
    });

    it('redirects to abandoned when the billing return nonce matches a non-pending change', async () => {
        // A change that was already abandoned should not re-trigger subscription lookup.
        getBillingChangeByNonceMock.mockResolvedValue({
            id: 55,
            storeHash: 'abc123',
            status: 'abandoned',
            targetChannelIds: [],
        });

        const response = await billingReturnGet(new Request(
            'http://localhost/api/billing/return?nonce=nonce-123',
        ));

        expect(response.status).toBe(302);
        expect(response.headers.get('location')).toBe(
            'https://app.example.test/?billing=abandoned&context=store%2Fabc123',
        );
        expect(listSubscriptionsByStoreMock).not.toHaveBeenCalled();
    });
});
