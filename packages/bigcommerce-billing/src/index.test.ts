import { describe, expect, it } from 'vitest';
import {
  createBigCommerceBillingClient,
  mapBillingProductLevelToTier,
  mapSubscriptionStatus,
  selectActiveSubscription,
} from './index';
import type { BillingSubscription } from './types';

const subscription = (
  id: string,
  status: BillingSubscription['status'],
  updatedAt: string,
): BillingSubscription => ({
  accountId: 'account',
  activationDate: '2026-01-01T00:00:00.000Z',
  billingInterval: 'MONTH',
  currentPeriodEnd: null,
  id,
  pricePerInterval: { currencyCode: 'USD', value: 0 },
  productLevel: 'starter',
  scopeId: 'store',
  status,
  updatedAt,
});

describe('@arcane/bigcommerce-billing helpers', () => {
  it('maps product levels and subscription statuses', () => {
    expect(mapBillingProductLevelToTier('plus:monthly')).toBe('plus');
    expect(mapBillingProductLevelToTier('unknown')).toBe('unknown');
    expect(mapBillingProductLevelToTier('')).toBe('free');
    expect(mapSubscriptionStatus('TRIALING')).toBe('trialing');
    expect(mapSubscriptionStatus('PAST_DUE')).toBe('past_due');
  });

  it('selects active access before stale suspended records', () => {
    expect(
      selectActiveSubscription([
        subscription('suspended', 'SUSPENDED', '2026-01-03T00:00:00.000Z'),
        subscription('active', 'ACTIVE', '2026-01-01T00:00:00.000Z'),
      ])?.id,
    ).toBe('active');
  });
});

describe('@arcane/bigcommerce-billing client', () => {
  const env = {
    BC_ACCOUNT_API_TOKEN: 'test-token',
    BC_APPLICATION_ID: 'app-123',
    BC_PARTNER_ACCOUNT_UUID: 'partner-uuid',
  };

  const createFetchMock = () =>
    async (..._args: Parameters<typeof fetch>) => new Response(JSON.stringify({
      data: {
        account: {
          subscriptions: {
            edges: [],
          },
        },
      },
    }), { status: 200 });

  it.each([
    ['https://api.bigcommerce.com', 'https://api.bigcommerce.com/accounts/partner-uuid/graphql'],
    ['https://api.bigcommerce.com/', 'https://api.bigcommerce.com/accounts/partner-uuid/graphql'],
    ['https://api.bigcommerce.com/accounts', 'https://api.bigcommerce.com/accounts/partner-uuid/graphql'],
    ['https://api.bigcommerce.com/accounts/partner-uuid', 'https://api.bigcommerce.com/accounts/partner-uuid/graphql'],
    ['https://api.bigcommerce.com/accounts/partner-uuid/graphql', 'https://api.bigcommerce.com/accounts/partner-uuid/graphql'],
  ])('normalizes billing API URL %s', async (apiUrl, expectedUrl) => {
    const fetchMock = createFetchMock();
    const calls: Array<Parameters<typeof fetch>> = [];
    const client = createBigCommerceBillingClient({
      env: {
        ...env,
        BC_UNIFIED_BILLING_API_URL: apiUrl,
      },
      fetchImpl: (async (...args: Parameters<typeof fetch>) => {
        calls.push(args);
        return fetchMock(...args);
      }) as typeof fetch,
    });

    await client.listSubscriptionsByStore('abc123');

    expect(calls[0]?.[0]).toBe(expectedUrl);
  });
});
