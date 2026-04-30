import { describe, expect, it } from 'vitest';
import {
    mapBillingProductLevelToTier,
    mapSubscriptionStatus,
    selectActiveSubscription,
} from '@/lib/services/billing/subscription';
import type { BillingSubscription } from '@/types';

describe('billing reconciliation helpers', () => {
    it('maps product levels onto local tiers', () => {
        expect(mapBillingProductLevelToTier('starter')).toBe('starter');
        expect(mapBillingProductLevelToTier('pro:3')).toBe('pro');
        expect(mapBillingProductLevelToTier('unknown')).toBe('free');
    });

    it('maps subscription statuses into the local billing status enum', () => {
        expect(mapSubscriptionStatus('ACTIVE')).toBe('active');
        expect(mapSubscriptionStatus('CANCELLED')).toBe('cancelled');
        expect(mapSubscriptionStatus('SUSPENDED')).toBe('suspended');
    });

    it('prefers the newest active subscription when several exist', () => {
        const subscriptions: BillingSubscription[] = [
            {
                accountId: 'acct',
                activationDate: '2026-04-01T00:00:00.000Z',
                billingInterval: 'MONTH',
                currentPeriodEnd: '2026-05-01T00:00:00.000Z',
                id: 'old-active',
                pricePerInterval: { currencyCode: 'USD', value: 19 },
                productLevel: 'starter',
                scopeId: 'abc123',
                status: 'ACTIVE',
                updatedAt: '2026-04-01T00:00:00.000Z',
            },
            {
                accountId: 'acct',
                activationDate: '2026-04-10T00:00:00.000Z',
                billingInterval: 'MONTH',
                currentPeriodEnd: '2026-05-10T00:00:00.000Z',
                id: 'new-active',
                pricePerInterval: { currencyCode: 'USD', value: 49 },
                productLevel: 'pro',
                scopeId: 'abc123',
                status: 'ACTIVE',
                updatedAt: '2026-04-10T00:00:00.000Z',
            },
        ];

        expect(selectActiveSubscription(subscriptions)?.id).toBe('new-active');
    });
});
