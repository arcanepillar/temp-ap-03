/** A plan tier identifier (e.g. `'free'`, `'pro'`, `'enterprise'`). Kept as a plain string alias so apps can extend it without modifying this package. */
export type PlanTier = string;

/** Normalised billing status used internally after mapping from the BC GraphQL `SubscriptionStatus` enum. */
export type BillingStatus = 'active' | 'cancelled' | 'past_due' | 'trialing' | 'suspended';

/** Billing recurrence interval as returned by the BigCommerce Unified Billing API. */
export type BillingInterval = 'MONTH' | 'ANNUAL' | 'QUARTER' | 'SEMIANNUAL' | 'ONCE';

/**
 * The kind of billing change being requested or recorded.
 *
 * `initial_purchase` — first-time subscription creation.
 * `upgrade` / `downgrade` — plan tier change.
 * `add_channels` / `remove_channels` — channel seat adjustment without tier change.
 * `cancel` — explicit cancellation request.
 */
export type BillingChangeKind =
  | 'initial_purchase'
  | 'upgrade'
  | 'add_channels'
  | 'downgrade'
  | 'remove_channels'
  | 'cancel';

/**
 * Lifecycle status of a billing change as tracked in the app's own database.
 *
 * `pending_checkout` — checkout URL has been created but not yet visited.
 * `pending_effective_date` — merchant paid but the change takes effect at period end.
 * `completed` — the change is fully applied.
 * `abandoned` — checkout was created but never completed.
 * `failed` — payment or API error during the change.
 */
export type BillingChangeStatus =
  | 'pending_checkout'
  | 'pending_effective_date'
  | 'completed'
  | 'abandoned'
  | 'failed';

/** Raw subscription status as returned by the BigCommerce GraphQL API. Maps to {@link BillingStatus} via `mapSubscriptionStatus`. */
export type SubscriptionStatus = 'ACTIVE' | 'CANCELLED' | 'PAST_DUE' | 'SUSPENDED' | 'TRIALING';

/**
 * A pricing quote computed before presenting a checkout to the merchant.
 *
 * Contains the breakdown (base + per-channel add-on) as well as the total
 * so the UI can show both line items and a summary without recalculating.
 */
export interface BillingQuote {
  addonPricePerChannel: number;
  basePrice: number;
  channelIds: number[];
  currencyCode: 'USD';
  interval: BillingInterval;
  monthlyTotal: number;
  tier: PlanTier;
}

/** Shape of the request body sent by the embedded app frontend to initiate a checkout. */
export interface CheckoutRequestBody {
  channelIds: number[];
  planKey?: PlanTier;
  tier?: PlanTier;
}

/** Shape of the request body sent to schedule a plan or channel change at period end. */
export interface ScheduleChangeRequestBody {
  channelIds: number[];
  tier: PlanTier;
}

/**
 * All fields required to create a BigCommerce Unified Billing checkout.
 *
 * `accountId` — the merchant's BC account UUID (not the store hash).
 * `scopeId` — the store hash; translated to a BC scope URN internally.
 * `productLevel` — the plan tier identifier as understood by the BC marketplace.
 * `subscriptionId` — present only when upgrading an existing subscription.
 * `trialDays` — omit entirely (not just `undefined`) when no trial is offered.
 */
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

/**
 * Result of a successful `createCheckout` call.
 *
 * The merchant should be redirected to `checkoutUrl` to complete payment.
 * `subscriptionId` is `null` for brand-new subscriptions where BC has not yet
 * assigned an ID; it is populated for upgrade/renewal checkouts.
 */
export interface BillingCheckout {
  checkoutId: string;
  checkoutUrl: string;
  status: string;
  subscriptionId: string | null;
}

/**
 * A normalised BigCommerce subscription record as returned by `listSubscriptionsByStore`.
 *
 * All identifier fields (`id`, `accountId`, `scopeId`) are plain strings —
 * BC-internal URN prefixes are stripped before this type is populated.
 */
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

/**
 * Minimal interface for a BigCommerce billing API client.
 *
 * Kept narrow so that test doubles and alternative implementations (e.g.
 * a mock for unit tests) only need to implement the three core operations.
 */
export interface BillingClient {
  cancelSubscription(subscriptionId: string): Promise<{ cancelledAt: string; subscriptionId: string }>;
  createCheckout(input: BillingCheckoutItemInput): Promise<BillingCheckout>;
  listSubscriptionsByStore(storeHash: string): Promise<BillingSubscription[]>;
}
