/**
 * Shared type definitions for the BigCommerce Unified Billing test server.
 *
 * All types mirror the shapes described in the real BC Unified Billing API
 * (see `knowledge/bigcommerce/unified-billing-api.md`). Keeping them aligned
 * ensures that the test server produces responses that our apps can consume
 * without branching on "test vs real".
 *
 * A few types (e.g. `SeedSubscriptionInput`, `RuntimeConfig`) are
 * server-internal and have no counterpart in the real API.
 */

/** Recurring billing cadences supported by BC Unified Billing. */
export type BillingInterval =
  | "MONTH"
  | "ANNUAL"
  | "QUARTER"
  | "SEMIANNUAL"
  | "ONCE";

/**
 * Lifecycle states a checkout session can be in.
 * COMPLETE and COMPLETED are both accepted because the real BC API has used
 * both spellings across versions — we normalize on read but accept either.
 */
export type CheckoutStatus = "PENDING" | "COMPLETE" | "COMPLETED" | "ABANDONED" | "EXPIRED";

/** Lifecycle states a subscription can be in. */
export type SubscriptionStatus =
  | "ACTIVE"
  | "CANCELLED"
  | "PAST_DUE"
  | "SUSPENDED"
  | "TRIALING";

/** BC Unified Billing currently only supports store-level scoping. */
export type ScopeType = "STORE";

/** BC Unified Billing currently only supports app product types. */
export type ProductType = "APPLICATION";

/**
 * Controls when a cancellation takes effect.
 * - `period_end`: subscription stays ACTIVE until `currentPeriodEnd`, then transitions to CANCELLED.
 * - `immediate`: subscription transitions to CANCELLED right away.
 */
export type CancelMode = "period_end" | "immediate";

/**
 * In-memory/DB representation of a checkout session created via CreateCheckout.
 *
 * All IDs are stored as raw values (no namespace prefix) internally; the
 * GraphQL layer adds prefixes before responding. The `requestJson` /
 * `responseJson` / `completionJson` blobs let the admin dashboard replay
 * the full lifecycle of a checkout for debugging purposes.
 */
export interface CheckoutRecord {
  id: string;
  status: CheckoutStatus;
  /** The URL the merchant is redirected to in order to confirm the checkout. */
  checkoutUrl: string;
  /** The URL the server redirects to after approval or abandonment. */
  redirectUrl: string;
  accountId: string;
  scopeId: string;
  scopeType: ScopeType;
  productId: string;
  productLevel: string;
  billingInterval: BillingInterval;
  priceValue: string;
  currencyCode: string;
  /** Populated on approval — links this checkout to the resulting subscription. */
  subscriptionId: string | null;
  description: string;
  trialDays?: number | null;
  /** Raw GraphQL request body, stored for audit/debug replay. */
  requestJson?: unknown;
  /** Response body returned to the caller at creation time. */
  responseJson?: unknown;
  /** Outcome written when the checkout is approved, abandoned, or expired. */
  completionJson?: unknown;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * In-memory/DB representation of a subscription.
 *
 * `cancelledAt` and `trialEndsAt` are stored internally for lifecycle
 * management but are NOT returned on the subscription node in the real BC API
 * response — they are delivered to apps only via webhook payloads.
 */
export interface SubscriptionRecord {
  id: string;
  accountId: string;
  activationDate: string;
  billingInterval: BillingInterval;
  createdAt: string;
  currentPeriodEnd: string | null;
  updatedAt: string;
  status: SubscriptionStatus;
  scopeId: string;
  scopeType: ScopeType;
  pricePerInterval: {
    value: string;
    currencyCode: string;
  };
  product: {
    id: string;
    type: ProductType;
    productLevel: string;
  };
  /** Scheduled or actual cancellation timestamp. NULL means not cancelled. */
  cancelledAt: string | null;
  /** When the trial period ends. NULL means no trial. */
  trialEndsAt?: string | null;
}

/**
 * Top-level shape of the JSON state file used for data import/export.
 * Consumed by `scripts/import-state.ts` and `StateStore.getState()`.
 */
export interface StateShape {
  checkouts: CheckoutRecord[];
  subscriptions: SubscriptionRecord[];
}

/** A monetary amount as submitted by the caller in a CreateCheckout request. */
export interface PriceInput {
  currencyCode: string;
  value: number;
}

/** Pricing plan details provided when creating a checkout session. */
export interface PricingPlanInput {
  interval: BillingInterval;
  price: PriceInput;
  /** Optional free-trial length. Absence means no trial. */
  trialDays?: number;
}

/**
 * Normalized internal representation of a CreateCheckout GraphQL request,
 * after namespace prefixes have been stripped by the GraphQL layer.
 * Both the BC "items array" format and the legacy flat format are parsed
 * into this shape before being persisted.
 */
export interface CreateCheckoutInput {
  accountId: string;
  description: string;
  pricingPlan: PricingPlanInput;
  product: {
    id: string;
    productLevel: string;
    type: ProductType;
  };
  redirectUrl: string;
  scope: {
    id: string;
    type: ScopeType;
  };
  /** Present for plan-upgrade checkouts that update an existing subscription. */
  subscriptionId?: string;
}

/** Query filters for the ListSubscriptions GraphQL operation. */
export interface ListSubscriptionsFilters {
  productId?: string;
  productType?: ProductType;
  scopeId?: string;
  scopeType?: ScopeType;
  /** ISO timestamp — only return subscriptions updated after this time. */
  updatedAfter?: string;
  status?: SubscriptionStatus;
  /** Fetch specific subscriptions by ID (used for batch refresh). */
  ids?: string[];
}

/**
 * Input for the admin-only `/admin/subscriptions/seed` endpoint.
 * Allows tests to inject a subscription into the DB without going through
 * the checkout flow, which is useful for setting up specific pre-conditions
 * (e.g. testing cancellation or renewal logic directly).
 */
export interface SeedSubscriptionInput {
  accountId: string;
  scopeId: string;
  productLevel: string;
  price: number;
  currencyCode: string;
  billingInterval: BillingInterval;
  currentPeriodEnd?: string;
  status?: SubscriptionStatus;
  trialEndsAt?: string;
}

/**
 * Server-wide runtime configuration resolved from environment variables at startup.
 *
 * `getCancelMode` / `setCancelMode` are functions rather than a plain property
 * because the admin dashboard can change the cancel mode at runtime via
 * `POST /admin/cancel-mode` without restarting the server.
 */
export interface RuntimeConfig {
  port: number;
  /** Must match the `{partnerAccountUuid}` segment in the GraphQL endpoint path. */
  partnerAccountUuid: string;
  /** The X-Auth-Token header value expected on all GraphQL requests. */
  accountApiToken: string;
  /** BC application ID (without the `bc/account/product/` prefix). */
  applicationId: string;
  stateFile: string;
  databaseUrl?: string;
  /** Default billing period length used when creating subscriptions. */
  defaultPeriodDays: number;
  baseUrl: string;
  /** Target URL for outbound billing webhook deliveries (optional — webhooks are skipped if absent). */
  webhookTargetUrl?: string;
  /** Secret used to sign outbound webhook JWTs; mirrors `CLIENT_SECRET` in apps. */
  webhookSigningSecret?: string;
  /**
   * Controls whether a scope is allowed a second trial after having used one.
   * - `block` (default): CreateCheckout returns an error if a trial has been used.
   * - `allow`: trials can be repeated freely (useful for development reset flows).
   */
  trialRepeatPolicy: "allow" | "block";
  getCancelMode: () => CancelMode;
  setCancelMode: (mode: CancelMode) => void;
}

/**
 * An audit log entry written to the `BillingEvent` table for every
 * significant state transition (checkout created/approved/abandoned,
 * subscription cancelled, webhook sent, etc.).
 */
export interface BillingEventRecord {
  id: number;
  type: string;
  checkoutId: string | null;
  subscriptionId: string | null;
  payloadJson: unknown;
  responseJson: unknown;
  createdAt: string;
}

/**
 * A paginated result from the ListSubscriptions operation.
 * The cursor encodes [updatedAtMs, id] as base64url to support stable
 * cursor-based pagination consistent with the real BC API.
 */
export interface SubscriptionsPage {
  subscriptions: SubscriptionRecord[];
  pageInfo: {
    hasNextPage: boolean;
    hasPreviousPage: boolean;
    startCursor: string | null;
    endCursor: string | null;
  };
}

/**
 * A record of an outbound webhook delivery attempt, including retry state.
 * Rows remain after delivery so the admin dashboard can show the full
 * delivery history and last response for debugging.
 */
export interface WebhookDeliveryRecord {
  id: number;
  subscriptionId: string | null;
  storeHash: string;
  targetUrl: string;
  payloadJson: unknown;
  /** Current delivery state: `pending`, `delivered`, or `failed`. */
  status: string;
  /** Number of delivery attempts made so far. */
  attempts: number;
  nextAttemptAt: string;
  lastAttemptAt: string | null;
  lastStatusCode: number | null;
  lastResponse: string | null;
  createdAt: string;
  updatedAt: string;
}
