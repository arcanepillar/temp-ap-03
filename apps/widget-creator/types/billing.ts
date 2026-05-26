/**
 * @module types/billing
 *
 * Billing domain types for Widget Creator. Covers the full BC Unified Billing lifecycle:
 * subscription state, checkout sessions, plan quotes, and billing change records.
 * These types are shared between server route handlers, the reconcile service, and the
 * billing page client components.
 */
import type { PlanTier } from './plan';

/** BC Unified Billing subscription interval values as used in the BC Billing API. */
export type BillingInterval = 'MONTH' | 'ANNUAL' | 'QUARTER' | 'SEMIANNUAL' | 'ONCE';

/**
 * Discriminant for classifying what kind of billing transition a plan change represents.
 * Used by `classifyBillingChange` to route checkout vs. scheduled-change vs. cancellation flows.
 */
export type BillingChangeKind =
    | 'initial_purchase'
    | 'upgrade'
    | 'add_channels'
    | 'downgrade'
    | 'remove_channels'
    | 'cancel';

/** Lifecycle states of a `BillingChange` record as it moves through the checkout/scheduling flow. */
export type BillingChangeStatus =
    | 'pending_checkout'
    | 'pending_effective_date'
    | 'completed'
    | 'abandoned'
    | 'failed';

/** Subscription status values returned by the BC Unified Billing API (uppercase). */
export type SubscriptionStatus = 'ACTIVE' | 'CANCELLED' | 'PAST_DUE' | 'SUSPENDED' | 'TRIALING';

/**
 * Fully computed billing quote for a tier + channel selection. Dollar amounts (not cents).
 * `providerProductLevel` maps to the BC marketplace plan level — passed verbatim to the
 * Unified Billing checkout API so BC can match the line item to the correct plan listing.
 */
export interface BillingQuote {
    addonPricePerChannel: number;
    basePrice: number;
    channelIds: number[];
    currencyCode: 'USD';
    interval: BillingInterval;
    monthlyTotal: number;
    providerProductLevel?: string;
    tier: Exclude<PlanTier, 'free'>;
    trialDays?: number;
}

/** Request body for `POST /api/billing/checkout`. `planKey` is preferred; `tier` is accepted for legacy callers. */
export interface CheckoutRequestBody {
    channelIds: number[];
    interval?: BillingInterval;
    planKey?: Exclude<PlanTier, 'free'>;
    tier?: Exclude<PlanTier, 'free'>;
}

/** Request body for `POST /api/billing/schedule-change` (downgrades and channel removals). */
export interface ScheduleChangeRequestBody {
    channelIds: number[];
    interval?: BillingInterval;
    planKey?: PlanTier;
    tier?: PlanTier;
}

/** Input shape for the BC Unified Billing checkout creation API call. */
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

/** Response from the BC Unified Billing checkout creation endpoint. `checkoutUrl` is the hosted payment page URL. */
export interface BillingCheckout {
    checkoutId: string;
    checkoutUrl: string;
    status: string;
    subscriptionId: string | null;
}

/** A BC Unified Billing subscription record as returned by the BC Billing API. */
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
