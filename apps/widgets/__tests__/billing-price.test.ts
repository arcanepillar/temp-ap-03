import { describe, expect, it } from 'vitest';
import { getAddonPricePerChannel, getBasePlanPrice, quotePlan } from '@/lib/services/billing/billing-logic';

describe('billing price helpers', () => {
    it('quotes the first channel at full price and later channels at 50%', () => {
        expect(quotePlan('starter', [3004, 1, 3004])).toEqual({
            addonPricePerChannel: 9.5,
            basePrice: 19,
            channelIds: [1, 3004],
            currencyCode: 'USD',
            interval: 'MONTH',
            monthlyTotal: 28.5,
            providerProductLevel: 'starter',
            tier: 'starter',
            trialDays: undefined,
        });
    });

    it('exposes the base and addon rates for paid tiers', () => {
        expect(getBasePlanPrice('pro')).toBe(49);
        expect(getAddonPricePerChannel('plus')).toBe(39.5);
    });
});
