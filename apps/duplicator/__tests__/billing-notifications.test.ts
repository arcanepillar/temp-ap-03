import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// --- Mock @arcane/notifications ---
const sendTrialStartedMock = vi.fn().mockResolvedValue(undefined);
const sendPlanUpgradedMock = vi.fn().mockResolvedValue(undefined);
const sendPaymentFailedMock = vi.fn().mockResolvedValue(undefined);
const sendSubscriptionCancelledMock = vi.fn().mockResolvedValue(undefined);
const updateTrialingMock = vi.fn().mockResolvedValue(undefined);
const updatePlanTierMock = vi.fn().mockResolvedValue(undefined);
const markChurnedMock = vi.fn().mockResolvedValue(undefined);

vi.mock('@arcane/notifications', () => ({
    createEmailClient: vi.fn(() => ({
        sendTrialStarted: sendTrialStartedMock,
        sendPlanUpgraded: sendPlanUpgradedMock,
        sendPaymentFailed: sendPaymentFailedMock,
        sendSubscriptionCancelled: sendSubscriptionCancelledMock,
    })),
    createCrmClient: vi.fn(() => ({
        updateTrialing: updateTrialingMock,
        updatePlanTier: updatePlanTierMock,
        markChurned: markChurnedMock,
    })),
}));

// --- Mock Prisma ---
const { prismaStoreFindUniqueMock, prismaUserFindUniqueMock } = vi.hoisted(() => ({
    prismaStoreFindUniqueMock: vi.fn(),
    prismaUserFindUniqueMock: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
    default: {
        store: { findUnique: prismaStoreFindUniqueMock },
        user: { findUnique: prismaUserFindUniqueMock },
    },
}));

// --- Mock @arcane/platform-client (not needed if local lookup succeeds) ---
vi.mock('@arcane/platform-client', () => ({
    createPlatformClient: vi.fn(),
}));

import { sendBillingLifecycleNotification } from '@/lib/services/billing/notifications';

const OWNER_EMAIL = 'merchant@store.com';

const setupEnv = () => {
    process.env.RESEND_API_KEY = 'test-resend-key';
    process.env.NOTIFICATIONS_FROM_EMAIL = 'noreply@test.com';
    process.env.BREVO_API_KEY = 'test-brevo-key';
    process.env.BREVO_LIST_ID_ACTIVE = '1';
    process.env.BREVO_LIST_ID_TRIALING = '2';
    process.env.BREVO_LIST_ID_CHURNED = '3';
};

const clearEnv = () => {
    delete process.env.RESEND_API_KEY;
    delete process.env.NOTIFICATIONS_FROM_EMAIL;
    delete process.env.BREVO_API_KEY;
    delete process.env.BREVO_LIST_ID_ACTIVE;
    delete process.env.BREVO_LIST_ID_TRIALING;
    delete process.env.BREVO_LIST_ID_CHURNED;
};

describe('sendBillingLifecycleNotification', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        setupEnv();
        prismaStoreFindUniqueMock.mockResolvedValue({ adminId: 42 });
        prismaUserFindUniqueMock.mockResolvedValue({ email: OWNER_EMAIL });
    });

    afterEach(() => clearEnv());

    it('sends trial-started email and CRM update when entering trialing', async () => {
        const trialEndsAt = new Date('2026-06-01');
        await sendBillingLifecycleNotification({
            storeHash: 'abc123',
            oldStatus: 'active',
            newStatus: 'trialing',
            oldTier: 'free',
            newTier: 'pro',
            trialEndsAt,
            currentPeriodEnd: null,
        });

        expect(sendTrialStartedMock).toHaveBeenCalledWith(
            expect.objectContaining({ to: OWNER_EMAIL, trialEndsAt }),
        );
        expect(updateTrialingMock).toHaveBeenCalledWith(
            expect.objectContaining({ email: OWNER_EMAIL, trialEndsAt }),
        );
    });

    it('does NOT resend trial-started if already trialing (duplicate webhook guard)', async () => {
        await sendBillingLifecycleNotification({
            storeHash: 'abc123',
            oldStatus: 'trialing',
            newStatus: 'trialing',
            oldTier: 'pro',
            newTier: 'pro',
            trialEndsAt: new Date('2026-06-01'),
            currentPeriodEnd: null,
        });

        expect(sendTrialStartedMock).not.toHaveBeenCalled();
    });

    it('sends plan-upgraded email and CRM update when tier increases', async () => {
        await sendBillingLifecycleNotification({
            storeHash: 'abc123',
            oldStatus: 'active',
            newStatus: 'active',
            oldTier: 'starter',
            newTier: 'pro',
            trialEndsAt: null,
            currentPeriodEnd: new Date('2026-06-01'),
        });

        expect(sendPlanUpgradedMock).toHaveBeenCalledWith(
            expect.objectContaining({ to: OWNER_EMAIL, newTier: 'pro' }),
        );
        expect(updatePlanTierMock).toHaveBeenCalledWith(
            expect.objectContaining({ email: OWNER_EMAIL, tier: 'pro' }),
        );
    });

    it('does NOT send upgrade email when tier is the same (duplicate webhook guard)', async () => {
        await sendBillingLifecycleNotification({
            storeHash: 'abc123',
            oldStatus: 'active',
            newStatus: 'active',
            oldTier: 'pro',
            newTier: 'pro',
            trialEndsAt: null,
            currentPeriodEnd: null,
        });

        expect(sendPlanUpgradedMock).not.toHaveBeenCalled();
    });

    it('sends payment-failed email when entering past_due', async () => {
        await sendBillingLifecycleNotification({
            storeHash: 'abc123',
            oldStatus: 'active',
            newStatus: 'past_due',
            oldTier: 'pro',
            newTier: 'pro',
            trialEndsAt: null,
            currentPeriodEnd: null,
        });

        expect(sendPaymentFailedMock).toHaveBeenCalledWith(
            expect.objectContaining({ to: OWNER_EMAIL }),
        );
    });

    it('does NOT resend payment-failed if already past_due (duplicate webhook guard)', async () => {
        await sendBillingLifecycleNotification({
            storeHash: 'abc123',
            oldStatus: 'past_due',
            newStatus: 'past_due',
            oldTier: 'pro',
            newTier: 'pro',
            trialEndsAt: null,
            currentPeriodEnd: null,
        });

        expect(sendPaymentFailedMock).not.toHaveBeenCalled();
    });

    it('sends cancelled email and CRM churn when entering cancelled', async () => {
        await sendBillingLifecycleNotification({
            storeHash: 'abc123',
            oldStatus: 'active',
            newStatus: 'cancelled',
            oldTier: 'pro',
            newTier: 'free',
            trialEndsAt: null,
            currentPeriodEnd: null,
        });

        expect(sendSubscriptionCancelledMock).toHaveBeenCalledWith(
            expect.objectContaining({ to: OWNER_EMAIL }),
        );
        expect(markChurnedMock).toHaveBeenCalledWith(
            expect.objectContaining({ email: OWNER_EMAIL }),
        );
    });

    it('does nothing when no env vars are set', async () => {
        clearEnv();
        await sendBillingLifecycleNotification({
            storeHash: 'abc123',
            oldStatus: 'active',
            newStatus: 'cancelled',
            oldTier: 'pro',
            newTier: 'free',
            trialEndsAt: null,
            currentPeriodEnd: null,
        });

        expect(sendSubscriptionCancelledMock).not.toHaveBeenCalled();
    });

    it('does nothing when owner email cannot be found', async () => {
        prismaStoreFindUniqueMock.mockResolvedValue(null);
        await sendBillingLifecycleNotification({
            storeHash: 'abc123',
            oldStatus: 'active',
            newStatus: 'cancelled',
            oldTier: 'pro',
            newTier: 'free',
            trialEndsAt: null,
            currentPeriodEnd: null,
        });

        expect(sendSubscriptionCancelledMock).not.toHaveBeenCalled();
    });
});
