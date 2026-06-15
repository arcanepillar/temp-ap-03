import { describe, expect, it } from 'vitest';
import {
  normalizeBillingStatus,
  reconcileCanvasBillingPayload,
  tierFromProductLevel,
} from '../billing';

describe('Canvas V2 billing helpers', () => {
  it('maps BigCommerce product levels back to Canvas tiers', () => {
    expect(tierFromProductLevel('pro')).toBe('pro');
    expect(tierFromProductLevel('agency:v2')).toBe('agency');
    expect(tierFromProductLevel('unknown')).toBe('free');
  });

  it('normalizes subscription statuses', () => {
    expect(normalizeBillingStatus('ACTIVE')).toBe('active');
    expect(normalizeBillingStatus('canceled')).toBe('cancelled');
    expect(normalizeBillingStatus('COMPLETE')).toBe('active');
    expect(normalizeBillingStatus('weird')).toBe('inactive');
  });

  it('reconciles subscription webhook payloads into plan updates', () => {
    expect(reconcileCanvasBillingPayload({
      subscription: {
        id: 'bc/account/subscription/sub_123',
        product: { productLevel: 'growth' },
        scope: { id: 'bc/account/scope/abc123' },
        status: 'ACTIVE',
      },
    })).toEqual({
      billingStatus: 'active',
      storeHash: 'abc123',
      subscriptionId: 'sub_123',
      tier: 'growth',
    });
  });

  it('returns null for payloads without a store scope', () => {
    expect(reconcileCanvasBillingPayload({ status: 'ACTIVE' })).toBeNull();
  });
});
