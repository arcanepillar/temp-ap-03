import type { PlanTier } from './plan';

export type BillingInterval = 'MONTH' | 'ANNUAL' | 'QUARTER' | 'SEMIANNUAL' | 'ONCE';

export type BillingChangeKind =
    | 'initial_purchase'
    | 'upgrade'
    | 'add_channels'
    | 'downgrade'
    | 'remove_channels'
    | 'cancel';

export type BillingChangeStatus =
    | 'pending_checkout'
    | 'pending_effective_date'
    | 'completed'
    | 'abandoned'
    | 'failed';

export type SubscriptionStatus = 'ACTIVE' | 'CANCELLED' | 'PAST_DUE' | 'SUSPENDED' | 'TRIALING';

export interface BillingQuote {
    addonPricePerChannel: number;
    basePrice: number;
    channelIds: number[];
    currencyCode: 'USD';
    interval: Extract<BillingInterval, 'MONTH'>;
    monthlyTotal: number;
    tier: Exclude<PlanTier, 'free'>;
}

export interface CheckoutRequestBody {
    channelIds: number[];
    tier: Exclude<PlanTier, 'free'>;
}

export interface ScheduleChangeRequestBody {
    channelIds: number[];
    tier: PlanTier;
}

export interface BillingCheckoutItemInput {
    accountId: string;
    currencyCode: 'USD';
    description: string;
    interval: BillingInterval;
    price: number;
    productLevel: string;
    redirectUrl: string;
    scopeId: string;
    scopeType: 'STORE';
    subscriptionId?: string;
    trialDays?: number;
}

export interface BillingCheckout {
    checkoutId: string;
    checkoutUrl: string;
    status: string;
    subscriptionId: string | null;
}

export interface BillingSubscription {
    accountId: string;
    activationDate: string;
    billingInterval: BillingInterval;
    currentPeriodEnd: string | null;
    id: string;
    pricePerInterval: {
        currencyCode: string;
        value: number;
    };
    productLevel: string;
    scopeId: string;
    status: SubscriptionStatus;
    updatedAt: string;
}
