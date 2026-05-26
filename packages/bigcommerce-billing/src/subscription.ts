import type { BillingStatus, BillingSubscription, PlanTier, SubscriptionStatus } from './types';

/**
 * Converts a BigCommerce `productLevel` string to the app's internal plan tier.
 *
 * BC product levels often carry additional metadata after a colon
 * (e.g. `"pro:v2"`). Only the first segment is meaningful as a tier key.
 * Falls back to `'free'` if the string is empty or malformed.
 */
export function mapBillingProductLevelToTier(productLevel: string): PlanTier {
  return productLevel.split(':')[0]?.trim().toLowerCase() || 'free';
}

/**
 * Maps the BigCommerce `SubscriptionStatus` enum to the app's `BillingStatus` type.
 *
 * BC returns uppercase enum values (`'ACTIVE'`, `'CANCELLED'`, etc.) while the
 * app uses lowercase strings for consistency with database storage and UI labels.
 * `ACTIVE` is the default case to handle any unknown future BC status values
 * gracefully rather than surfacing a broken state to the merchant.
 */
export function mapSubscriptionStatus(status: SubscriptionStatus): BillingStatus {
  switch (status) {
    case 'CANCELLED':
      return 'cancelled';
    case 'PAST_DUE':
      return 'past_due';
    case 'SUSPENDED':
      return 'suspended';
    case 'TRIALING':
      return 'trialing';
    case 'ACTIVE':
    default:
      return 'active';
  }
}

/**
 * Picks the most relevant subscription from a list that may contain duplicates
 * or historical records for the same store.
 *
 * Selection priority (highest wins):
 * 1. `ACTIVE` — the merchant has a live, paid subscription.
 * 2. `TRIALING` — still within the trial window.
 * 3. `SUSPENDED` — payment failed but not yet fully cancelled.
 * 4. Most recently updated record — fallback when all are cancelled.
 *
 * Subscriptions are sorted by `updatedAt` descending first so that within a
 * given status tier, the newest record wins. This handles edge cases such as
 * an accidental duplicate subscription for the same store.
 */
export function selectActiveSubscription(
  subscriptions: BillingSubscription[],
): BillingSubscription | null {
  const sorted = [...subscriptions].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );

  return sorted.find((subscription) => subscription.status === 'ACTIVE')
    ?? sorted.find((subscription) => subscription.status === 'TRIALING')
    ?? sorted.find((subscription) => subscription.status === 'SUSPENDED')
    ?? sorted[0]
    ?? null;
}
