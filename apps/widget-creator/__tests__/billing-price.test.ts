import { describe, expect, it } from 'vitest';
import { getPlan } from '@arcane/billing';
import {
    PAID_PLAN_KEYS,
    WIDGET_CREATOR_PLAN_FEATURES,
    widgetCreatorBillingCatalog,
} from '@/lib/billing/catalog';
import { getAddonPricePerChannel, getBasePlanPrice, quotePlan } from '@/lib/services/billing/billing-logic';

describe('billing price helpers', () => {
    it('quotes the first channel at full price and later channels at 50%', () => {
        expect(quotePlan('starter', [3004, 1, 3004])).toEqual({
            addonPricePerChannel: 6,
            basePrice: 12,
            channelIds: [1, 3004],
            currencyCode: 'USD',
            interval: 'MONTH',
            monthlyTotal: 18,
            providerProductLevel: 'starter',
            tier: 'starter',
            trialDays: undefined,
        });
    });

    it('exposes the base and addon rates for paid tiers', () => {
        expect(getBasePlanPrice('pro')).toBe(29);
        expect(getAddonPricePerChannel('plus')).toBe(34.5);
    });

    it('exposes Widget Creator paid plans in rank order', () => {
        expect(PAID_PLAN_KEYS).toEqual(['starter', 'pro', 'plus']);
    });

    it('keeps catalog prices and channel add-ons aligned with the product defaults', () => {
        expect(getPlan(widgetCreatorBillingCatalog, 'starter')?.prices.MONTH?.amountCents).toBe(1200);
        expect(getPlan(widgetCreatorBillingCatalog, 'starter')?.channelPolicy.addonPriceCents?.MONTH).toBe(600);
        expect(getPlan(widgetCreatorBillingCatalog, 'pro')?.prices.MONTH?.amountCents).toBe(2900);
        expect(getPlan(widgetCreatorBillingCatalog, 'pro')?.channelPolicy.addonPriceCents?.MONTH).toBe(1450);
        expect(getPlan(widgetCreatorBillingCatalog, 'plus')?.prices.MONTH?.amountCents).toBe(6900);
        expect(getPlan(widgetCreatorBillingCatalog, 'plus')?.channelPolicy.addonPriceCents?.MONTH).toBe(3450);
    });

    it('keeps entitlement limits aligned with the Widget Creator tiers', () => {
        expect(WIDGET_CREATOR_PLAN_FEATURES.free).toMatchObject({
            importExport: false,
            maxChannels: 1,
            maxPublishedTemplates: 1,
            rollback: false,
            versionHistoryLimit: 0,
        });
        expect(WIDGET_CREATOR_PLAN_FEATURES.starter).toMatchObject({
            importExport: false,
            maxChannels: null,
            maxPublishedTemplates: 5,
            rollback: true,
            versionHistoryLimit: 3,
        });
        expect(WIDGET_CREATOR_PLAN_FEATURES.pro).toMatchObject({
            importExport: true,
            maxPublishedTemplates: 25,
            versionHistoryLimit: 25,
        });
        expect(WIDGET_CREATOR_PLAN_FEATURES.plus).toMatchObject({
            importExport: true,
            maxPublishedTemplates: 100,
            versionHistoryLimit: 100,
        });
    });
});
