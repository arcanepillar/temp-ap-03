export type BillingInterval =
  | "MONTH"
  | "ANNUAL"
  | "QUARTER"
  | "SEMIANNUAL"
  | "ONCE";

export type CheckoutStatus = "PENDING" | "COMPLETE" | "COMPLETED" | "ABANDONED" | "EXPIRED";
export type SubscriptionStatus =
  | "ACTIVE"
  | "CANCELLED"
  | "PAST_DUE"
  | "SUSPENDED"
  | "TRIALING";
export type ScopeType = "STORE";
export type ProductType = "APPLICATION";
export type CancelMode = "period_end" | "immediate";

export interface CheckoutRecord {
  id: string;
  status: CheckoutStatus;
  checkoutUrl: string;
  redirectUrl: string;
  accountId: string;
  scopeId: string;
  scopeType: ScopeType;
  productId: string;
  productLevel: string;
  billingInterval: BillingInterval;
  priceValue: string;
  currencyCode: string;
  subscriptionId: string | null;
  description: string;
  trialDays?: number | null;
  requestJson?: unknown;
  responseJson?: unknown;
  completionJson?: unknown;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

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
  cancelledAt: string | null;
  trialEndsAt?: string | null;
}

export interface StateShape {
  checkouts: CheckoutRecord[];
  subscriptions: SubscriptionRecord[];
}

export interface PriceInput {
  currencyCode: string;
  value: number;
}

export interface PricingPlanInput {
  interval: BillingInterval;
  price: PriceInput;
  trialDays?: number;
}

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
  subscriptionId?: string;
}

export interface ListSubscriptionsFilters {
  productId?: string;
  productType?: ProductType;
  scopeId?: string;
  scopeType?: ScopeType;
  updatedAfter?: string;
  status?: SubscriptionStatus;
  ids?: string[];
}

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

export interface RuntimeConfig {
  port: number;
  partnerAccountUuid: string;
  accountApiToken: string;
  applicationId: string;
  stateFile: string;
  databaseUrl?: string;
  defaultPeriodDays: number;
  baseUrl: string;
  webhookTargetUrl?: string;
  webhookSigningSecret?: string;
  trialRepeatPolicy: "allow" | "block";
  getCancelMode: () => CancelMode;
  setCancelMode: (mode: CancelMode) => void;
}

export interface BillingEventRecord {
  id: number;
  type: string;
  checkoutId: string | null;
  subscriptionId: string | null;
  payloadJson: unknown;
  responseJson: unknown;
  createdAt: string;
}

export interface SubscriptionsPage {
  subscriptions: SubscriptionRecord[];
  pageInfo: {
    hasNextPage: boolean;
    hasPreviousPage: boolean;
    startCursor: string | null;
    endCursor: string | null;
  };
}

export interface WebhookDeliveryRecord {
  id: number;
  subscriptionId: string | null;
  storeHash: string;
  targetUrl: string;
  payloadJson: unknown;
  status: string;
  attempts: number;
  nextAttemptAt: string;
  lastAttemptAt: string | null;
  lastStatusCode: number | null;
  lastResponse: string | null;
  createdAt: string;
  updatedAt: string;
}
