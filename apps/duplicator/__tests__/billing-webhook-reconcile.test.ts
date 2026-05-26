import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
    completeBillingChangeMock,
    getOrCreatePlanMock,
    getPendingBillingChangeForStoreMock,
    updatePlanBillingStateMock,
} = vi.hoisted(() => ({
    completeBillingChangeMock: vi.fn(),
    getOrCreatePlanMock: vi.fn(),
    getPendingBillingChangeForStoreMock: vi.fn(),
    updatePlanBillingStateMock: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
    completeBillingChange: completeBillingChangeMock,
    getOrCreatePlan: getOrCreatePlanMock,
    getPendingBillingChangeForStore: getPendingBillingChangeForStoreMock,
    updatePlanBillingState: updatePlanBillingStateMock,
}));

// Prevent notifications module from initialising prisma during test imports
vi.mock('@/lib/services/billing/notifications', () => ({
    sendBillingLifecycleNotification: vi.fn().mockResolvedValue(undefined),
}));

import { syncPlanFromWebhookPayload } from '@/lib/services/billing/reconcile';

describe('syncPlanFromWebhookPayload', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        updatePlanBillingStateMock.mockResolvedValue({ storeHash: 'abc123' });
        completeBillingChangeMock.mockResolvedValue(undefined);
    });

    it('applies the pending checkout channel selection once the webhook confirms the subscription', async () => {
        getOrCreatePlanMock.mockResolvedValue({
            activatedChannelIds: [1],
            cancelScheduledAt: new Date('2026-05-16T00:00:00.000Z'),
            channelCount: 1,
        });
        getPendingBillingChangeForStoreMock.mockResolvedValue({
            id: 7,
            status: 'pending_checkout',
            targetChannelIds: [1, 3004],
            targetSubscriptionId: null,
            targetTier: 'pro',
        });

        await syncPlanFromWebhookPayload('abc123', {
            billingStatus: 'active',
            channelCount: 2,
            currentPeriodEnd: new Date('2026-05-16T00:00:00.000Z'),
            subscriptionId: 'sub-1',
            tier: 'pro',
        });

        expect(updatePlanBillingStateMock).toHaveBeenCalledWith('abc123', expect.objectContaining({
            activatedChannelIds: [1, 3004],
            billingStatus: 'active',
            cancelScheduledAt: null,
            catalogVersion: '2026-05-10',
            channelCount: 2,
            currentPeriodEnd: new Date('2026-05-16T00:00:00.000Z'),
            priceCents: 4900,
            providerProductLevel: 'pro',
            reconciliationStatus: 'ok',
            subscriptionId: 'sub-1',
            tier: 'pro',
            trialEndsAt: null,
        }));
        expect(completeBillingChangeMock).toHaveBeenCalledWith(7);
    });

    it('resets the store to free when a cancellation webhook arrives', async () => {
        getOrCreatePlanMock.mockResolvedValue({
            activatedChannelIds: [1, 3004],
            cancelScheduledAt: new Date('2026-05-16T00:00:00.000Z'),
            channelCount: 2,
        });
        getPendingBillingChangeForStoreMock.mockResolvedValue({
            id: 9,
            status: 'pending_effective_date',
            targetChannelIds: [],
            targetSubscriptionId: 'sub-1',
            targetTier: 'free',
        });

        await syncPlanFromWebhookPayload('abc123', {
            billingStatus: 'cancelled',
            channelCount: 2,
            currentPeriodEnd: new Date('2026-05-16T00:00:00.000Z'),
            subscriptionId: 'sub-1',
            tier: 'starter',
        });

        expect(updatePlanBillingStateMock).toHaveBeenCalledWith('abc123', expect.objectContaining({
            activatedChannelIds: [],
            billingStatus: 'cancelled',
            cancelScheduledAt: null,
            catalogVersion: '2026-05-10',
            channelCount: 1,
            currentPeriodEnd: new Date('2026-05-16T00:00:00.000Z'),
            priceCents: 0,
            providerProductLevel: 'free',
            reconciliationStatus: 'ok',
            subscriptionId: 'sub-1',
            tier: 'free',
            trialEndsAt: null,
        }));
        expect(completeBillingChangeMock).toHaveBeenCalledWith(9);
    });
});
