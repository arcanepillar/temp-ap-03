import type { BillingStatus, BillingSubscription, PlanTier, SubscriptionStatus } from '@/types';

export function mapBillingProductLevelToTier(productLevel: string): PlanTier {
    const normalized = productLevel.split(':')[0]?.trim().toLowerCase();

    switch (normalized) {
        case 'starter':
        case 'pro':
        case 'plus':
        case 'free':
            return normalized;
        default:
            return 'free';
    }
}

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
