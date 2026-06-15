/**
 * @module billing
 * Canvas V2 billing catalog and checkout helpers. The editor is never gated;
 * billing only changes per-channel quotas for target creation and publishing.
 */
import { getCanvasTierQuotas } from '@arcane/canvas-editor';

export type CanvasBillingTier = 'agency' | 'free' | 'growth' | 'pro' | 'starter';

export interface CanvasBillingPlan {
  description: string;
  label: string;
  monthlyCents: number;
  providerProductLevel: string | null;
  tier: CanvasBillingTier;
}

export interface CanvasBillingCheckout {
  checkoutId: string;
  checkoutUrl: string;
  devMode: boolean;
  tier: CanvasBillingTier;
}

export interface CanvasBillingReconciliation {
  billingStatus: 'active' | 'cancelled' | 'expired' | 'inactive' | 'past_due' | 'pending';
  storeHash: string;
  subscriptionId: string | null;
  tier: CanvasBillingTier;
}

interface CanvasBillingPayloadFragment {
  id?: unknown;
  product?: { productLevel?: unknown };
  productLevel?: unknown;
  scope?: { id?: unknown };
  status?: unknown;
  storeHash?: unknown;
  subscriptionId?: unknown;
  subscription?: CanvasBillingPayloadFragment;
}

const CANVAS_BILLING_PLANS: CanvasBillingPlan[] = [
  {
    description: 'One content page, no media library.',
    label: 'Free',
    monthlyCents: 0,
    providerProductLevel: null,
    tier: 'free',
  },
  {
    description: 'Starter quotas for pages, catalog content, widgets, media, and revisions.',
    label: 'Starter',
    monthlyCents: 1900,
    providerProductLevel: 'starter',
    tier: 'starter',
  },
  {
    description: 'Growth quotas for expanding multi-channel content operations.',
    label: 'Growth',
    monthlyCents: 4900,
    providerProductLevel: 'growth',
    tier: 'growth',
  },
  {
    description: 'Pro quotas for high-volume product and content teams.',
    label: 'Pro',
    monthlyCents: 9900,
    providerProductLevel: 'pro',
    tier: 'pro',
  },
  {
    description: 'Agency quotas for large stores and client portfolios.',
    label: 'Agency',
    monthlyCents: 19900,
    providerProductLevel: 'agency',
    tier: 'agency',
  },
];

/** Returns the billing catalog enriched with quota values used by the app UI. */
export function listCanvasBillingPlans() {
  return CANVAS_BILLING_PLANS.map((plan) => ({
    ...plan,
    quotas: getCanvasTierQuotas(plan.tier),
  }));
}

/** Coerces route input into a known Canvas billing tier. */
export function parseCanvasBillingTier(value: unknown): CanvasBillingTier | null {
  return CANVAS_BILLING_PLANS.some((plan) => plan.tier === value) ? value as CanvasBillingTier : null;
}

/** Maps a BigCommerce product level back to the Canvas tier catalog. */
export function tierFromProductLevel(productLevel: unknown): CanvasBillingTier {
  const normalized = String(productLevel ?? '').split(':')[0]?.trim().toLowerCase();
  return CANVAS_BILLING_PLANS.find((plan) =>
    plan.providerProductLevel === normalized || plan.tier === normalized,
  )?.tier ?? 'free';
}

/** Normalizes BigCommerce subscription statuses into app-local billing states. */
export function normalizeBillingStatus(status: unknown): CanvasBillingReconciliation['billingStatus'] {
  const normalized = String(status ?? '').trim().toLowerCase();
  if (['active', 'cancelled', 'expired', 'inactive', 'past_due', 'pending'].includes(normalized)) {
    return normalized as CanvasBillingReconciliation['billingStatus'];
  }
  if (normalized === 'canceled') return 'cancelled';
  if (normalized === 'complete') return 'active';
  return 'inactive';
}

/** Extracts the raw ID segment from BigCommerce global IDs. */
function billingGlobalIdValue(value: unknown): string | null {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  return raw.split('/').at(-1) ?? raw;
}

/**
 * Converts Unified Billing webhook or checkout payload fragments into the plan
 * mutation shape used by Canvas. It accepts multiple nested shapes because BC
 * webhook and GraphQL responses differ slightly by lifecycle event.
 */
export function reconcileCanvasBillingPayload(payload: unknown): CanvasBillingReconciliation | null {
  const body = payload as CanvasBillingPayloadFragment & { data?: unknown };
  const data = body.data as CanvasBillingPayloadFragment | undefined;
  const subscription = body.subscription ?? data?.subscription ?? data;
  const storeHash = String(
    body.storeHash
    ?? billingGlobalIdValue(subscription?.scope?.id)
    ?? billingGlobalIdValue(body.scope?.id)
    ?? '',
  ).trim();
  if (!storeHash) return null;

  return {
    billingStatus: normalizeBillingStatus(subscription?.status ?? body.status),
    storeHash,
    subscriptionId: billingGlobalIdValue(subscription?.id ?? body.subscriptionId),
    tier: tierFromProductLevel(subscription?.product?.productLevel ?? body.product?.productLevel ?? body.productLevel),
  };
}

/** Builds the merchant-visible checkout description sent to Unified Billing. */
function checkoutDescription(plan: CanvasBillingPlan): string {
  return `${plan.label} plan for Canvas V2`;
}

/** Returns true when the server has enough partner credentials to call BC billing. */
function hasUnifiedBillingConfig(): boolean {
  return Boolean(
    process.env.BC_PARTNER_ACCOUNT_UUID
    && process.env.BC_UNIFIED_BILLING_TOKEN
    && process.env.BC_UNIFIED_BILLING_APP_ID,
  );
}

/** Creates the BigCommerce GraphQL global ID required by Unified Billing. */
function billingGlobalId(type: string, id: string | number): string {
  return `bc/account/${type}/${id}`;
}

/** Calls BigCommerce Unified Billing to create a hosted checkout. */
async function createUnifiedBillingCheckout(input: {
  appBaseUrl: string;
  merchantAccountUuid: string;
  plan: CanvasBillingPlan;
  storeHash: string;
}): Promise<CanvasBillingCheckout> {
  if (!input.plan.providerProductLevel) {
    throw new Error('Free plan does not require checkout.');
  }

  const partnerAccountUuid = process.env.BC_PARTNER_ACCOUNT_UUID;
  const token = process.env.BC_UNIFIED_BILLING_TOKEN;
  const appId = process.env.BC_UNIFIED_BILLING_APP_ID;
  if (!partnerAccountUuid || !token || !appId) {
    throw new Error('Unified Billing is not configured.');
  }

  const endpoint = process.env.BC_UNIFIED_BILLING_API_URL
    ?? `https://api.bigcommerce.com/accounts/${partnerAccountUuid}/graphql`;
  const nonce = crypto.randomUUID();
  const response = await fetch(endpoint, {
    body: JSON.stringify({
      query: `mutation ($checkout: CreateCheckoutInput!) {
        checkout {
          createCheckout(input: $checkout) {
            checkout { id status checkoutUrl }
          }
        }
      }`,
      variables: {
        checkout: {
          accountId: billingGlobalId('account', input.merchantAccountUuid),
          items: [{
            description: checkoutDescription(input.plan),
            pricingPlan: {
              interval: 'MONTH',
              price: {
                currencyCode: 'USD',
                value: input.plan.monthlyCents / 100,
              },
              trialDays: 0,
            },
            product: {
              id: billingGlobalId('product', appId),
              productLevel: input.plan.providerProductLevel,
              type: 'APPLICATION',
            },
            redirectUrl: `${input.appBaseUrl.replace(/\/+$/, '')}/api/billing/return?nonce=${nonce}`,
            scope: {
              id: billingGlobalId('scope', input.storeHash),
              type: 'STORE',
            },
          }],
        },
      },
    }),
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'x-auth-token': token,
    },
    method: 'POST',
  });

  const body = await response.json().catch(() => null) as {
    data?: { checkout?: { createCheckout?: { checkout?: { checkoutUrl?: string; id?: string } } } };
    errors?: Array<{ message?: string }>;
  } | null;
  if (!response.ok || body?.errors?.length) {
    throw new Error(body?.errors?.[0]?.message ?? `Unified Billing checkout failed with HTTP ${response.status}.`);
  }

  const checkout = body?.data?.checkout?.createCheckout?.checkout;
  if (!checkout?.checkoutUrl || !checkout.id) {
    throw new Error('Unified Billing response did not include a checkout URL.');
  }

  return {
    checkoutId: checkout.id,
    checkoutUrl: checkout.checkoutUrl,
    devMode: false,
    tier: input.plan.tier,
  };
}

/**
 * Creates a checkout when billing is configured, otherwise returns a dev URL so
 * local route and UI flows can be exercised without partner account secrets.
 */
export async function createCanvasBillingCheckout(input: {
  appBaseUrl: string;
  merchantAccountUuid?: string | null;
  storeHash: string;
  tier: CanvasBillingTier;
}): Promise<CanvasBillingCheckout> {
  const plan = CANVAS_BILLING_PLANS.find((candidate) => candidate.tier === input.tier);
  if (!plan) throw new Error('Unknown billing plan.');
  if (plan.tier === 'free') throw new Error('Free plan does not require checkout.');

  if (hasUnifiedBillingConfig()) {
    const merchantAccountUuid = input.merchantAccountUuid ?? process.env.CANVAS_V2_DEV_MERCHANT_ACCOUNT_UUID;
    if (!merchantAccountUuid) {
      throw new Error('Billing checkout requires a merchant account UUID.');
    }
    return createUnifiedBillingCheckout({
      appBaseUrl: input.appBaseUrl,
      merchantAccountUuid,
      plan,
      storeHash: input.storeHash,
    });
  }

  return {
    checkoutId: `dev_${crypto.randomUUID()}`,
    checkoutUrl: `/billing/dev-checkout/${encodeURIComponent(plan.tier)}`,
    devMode: true,
    tier: plan.tier,
  };
}
