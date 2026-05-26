import { describe, expect, it } from 'vitest';

import {
  centsToDollars,
  classifyBillingChange,
  defineBillingCatalog,
  filterEligibleBillableChannels,
  quoteBillingPlan,
  resolveBillingProductLevel,
} from './index.js';

const catalog = defineBillingCatalog({
  appName: 'Test App',
  appSlug: 'test',
  defaultCurrencyCode: 'USD',
  defaultInterval: 'MONTH',
  version: 'test',
  plans: [
    {
      channelPolicy: { freeMode: 'first_use_lock', includedChannels: 1, mode: 'selected_with_addons' },
      description: 'Free',
      entitlements: { history: false },
      featureBullets: ['One channel'],
      isFree: true,
      key: 'free',
      label: 'Free',
      prices: {},
      rank: 0,
    },
    {
      channelPolicy: {
        addonPriceCents: { MONTH: 950 },
        includedChannels: 1,
        maxChannels: null,
        mode: 'selected_with_addons',
      },
      description: 'Starter',
      entitlements: { history: true },
      featureBullets: ['History'],
      key: 'starter',
      label: 'Starter',
      prices: { MONTH: { amountCents: 1900, currencyCode: 'USD', interval: 'MONTH' } },
      providerProductLevel: 'starter',
      rank: 10,
    },
    {
      channelPolicy: {
        addonPriceCents: { MONTH: 2450 },
        includedChannels: 1,
        maxChannels: null,
        mode: 'selected_with_addons',
      },
      description: 'Pro',
      entitlements: { history: true },
      featureBullets: ['Pro'],
      key: 'pro',
      label: 'Pro',
      prices: { MONTH: { amountCents: 4900, currencyCode: 'USD', interval: 'MONTH' } },
      providerProductLevel: 'pro',
      rank: 20,
    },
  ],
});

describe('@arcane/billing', () => {
  it('quotes paid plans with channel add-ons in cents', () => {
    const quote = quoteBillingPlan(catalog, {
      channelIds: [2, 1, 2],
      planKey: 'starter',
    });

    expect(quote).toMatchObject({
      addonPricePerChannelCents: 950,
      basePriceCents: 1900,
      channelIds: [1, 2],
      extraChannelCount: 1,
      totalCents: 2850,
    });
    expect(centsToDollars(quote.totalCents)).toBe(28.5);
  });

  it('classifies tier and channel changes', () => {
    expect(classifyBillingChange(
      catalog,
      { activatedChannelIds: [], channelCount: 1, planKey: 'free', subscriptionId: null },
      'starter',
      [1],
    )).toBe('initial_purchase');
    expect(classifyBillingChange(
      catalog,
      { activatedChannelIds: [1], channelCount: 1, planKey: 'starter', subscriptionId: 'sub' },
      'pro',
      [1],
    )).toBe('upgrade');
    expect(classifyBillingChange(
      catalog,
      { activatedChannelIds: [1], channelCount: 1, planKey: 'pro', subscriptionId: 'sub' },
      'starter',
      [1],
    )).toBe('downgrade');
    expect(classifyBillingChange(
      catalog,
      { activatedChannelIds: [1], channelCount: 1, planKey: 'starter', subscriptionId: 'sub' },
      'starter',
      [1, 2],
    )).toBe('add_channels');
  });

  it('resolves product levels with safe unknown fallbacks', () => {
    expect(resolveBillingProductLevel(catalog, 'pro:monthly')).toMatchObject({
      matched: true,
      planKey: 'pro',
      reconciliationStatus: 'ok',
    });
    expect(resolveBillingProductLevel(catalog, '')).toMatchObject({
      matched: true,
      planKey: 'free',
      reconciliationStatus: 'ok',
    });
    expect(resolveBillingProductLevel(catalog, 'enterprise')).toMatchObject({
      matched: false,
      planKey: 'free',
      reconciliationStatus: 'unknown_product_level',
    });
  });

  it('filters billable channels to active listable storefront channels', () => {
    expect(filterEligibleBillableChannels([
      { id: 1, platform: 'bigcommerce', status: 'active', type: 'storefront' },
      { id: 2, platform: 'pos', status: 'active', type: 'pos' },
      { id: 3, platform: 'bigcommerce', status: 'inactive', type: 'storefront' },
      { id: 4, is_listable_from_ui: false, platform: 'bigcommerce', status: 'active', type: 'storefront' },
    ])).toEqual([
      { id: 1, platform: 'bigcommerce', status: 'active', type: 'storefront' },
    ]);
  });
});
