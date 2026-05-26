/**
 * @module @arcane/bigcommerce-billing/client
 * HTTP client for the BigCommerce Unified Billing GraphQL API.
 *
 * All BigCommerce billing operations (checkout creation, subscription listing,
 * cancellation) go through the partner-level GraphQL API. This client handles:
 * - Building the correct GraphQL endpoint URL from env vars.
 * - Translating plain identifiers (store hash, product ID) to BC's full URN format.
 * - Normalising the deeply nested GraphQL response into flat domain types.
 *
 * Required env vars:
 * - BC_PARTNER_ACCOUNT_UUID — the partner's account UUID for the GraphQL URL.
 * - BC_ACCOUNT_API_TOKEN — partner-level API token (not store-level).
 * - BC_APPLICATION_ID — the app product ID in the BigCommerce marketplace.
 * - BC_UNIFIED_BILLING_API_URL — optional override for the BC API base URL.
 */
import type {
  BillingCheckout,
  BillingCheckoutItemInput,
  BillingClient,
  BillingSubscription,
} from './types';

/**
 * Error thrown when a BigCommerce billing API request fails.
 * `status` mirrors the HTTP response code or 502 for GraphQL-level errors.
 */
export class BigCommerceBillingError extends Error {
  status: number;

  constructor(status: number, message?: string) {
    super(message);
    this.name = 'BigCommerceBillingError';
    this.status = status;
  }
}

const createHttpError = (status: number, message?: string) =>
  new BigCommerceBillingError(status, message);

/** Converts a store hash to the BigCommerce scope URN format. */
const toScopeId = (hash: string) => `bc/account/scope/${hash}`;
/** Converts a product UUID to the BigCommerce product URN format. */
const toProductId = (id: string) => `bc/account/product/${id}`;
/** Converts a partner account UUID to the BigCommerce account URN format. */
const toAccountId = (uuid: string) => `bc/account/account/${uuid}`;

/**
 * Extracts the raw store hash from a BigCommerce scope URN.
 * Falls back to the original string if the expected prefix is absent.
 */
const extractStoreHash = (scopeId: string) =>
  scopeId.startsWith('bc/account/scope/') ? scopeId.slice('bc/account/scope/'.length) : scopeId;

const CREATE_CHECKOUT_MUTATION = `
mutation CreateCheckout($checkout: CreateCheckoutInput!) {
  checkout {
    createCheckout(input: $checkout) {
      checkout {
        id
        status
        checkoutUrl
        items(first: 1) {
          edges {
            node {
              subscriptionId
            }
          }
        }
      }
    }
  }
}
`;

const LIST_SUBSCRIPTIONS_QUERY = `
query ListSubscriptions($filters: SubscriptionFiltersInput) {
  account {
    subscriptions(filters: $filters) {
      edges {
        node {
          id
          accountId
          activationDate
          billingInterval
          currentPeriodEnd
          updatedAt
          status
          scope {
            id
            type
          }
          pricePerInterval {
            value
            currencyCode
          }
          product {
            productLevel
            id
            type
          }
        }
      }
    }
  }
}
`;

const CANCEL_SUBSCRIPTION_MUTATION = `
mutation CancelSubscription($subscription: CancelSubscriptionInput!) {
  subscription {
    cancelSubscription(input: $subscription) {
      subscriptionId
      cancelledAt
    }
  }
}
`;

/** Standard GraphQL response envelope with optional errors. */
type GraphQlResponse<T> = {
  data?: T;
  errors?: Array<{ message?: string }>;
};

/** Options for {@link createBigCommerceBillingClient}. Both fields are optional for testing. */
export interface BigCommerceBillingClientOptions {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}

const getRequiredEnv = (env: NodeJS.ProcessEnv, name: string) => {
  const value = env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
};

/**
 * Normalises money values from the BC API which can be strings, numbers, or null.
 * The BC GraphQL API returns numeric prices as strings in some responses.
 */
const normalizeMoneyValue = (value: number | string | null | undefined) => {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Number(value);
  return 0;
};

/**
 * Constructs the BigCommerce Unified Billing GraphQL endpoint URL.
 *
 * The BC API URL can arrive in several forms depending on environment:
 * - Full URL with `/graphql` suffix already present.
 * - URL ending at the account ID without `/graphql`.
 * - Base URL ending at `/accounts`.
 * - Base URL without any account path.
 * This function normalises all four forms.
 */
const buildGraphQlUrl = (apiBaseUrl: string, partnerAccountUuid: string) => {
  const trimmed = apiBaseUrl.replace(/\/+$/, '');

  if (/\/accounts\/[^/]+\/graphql$/.test(trimmed)) {
    return trimmed;
  }

  if (/\/accounts\/[^/]+$/.test(trimmed)) {
    return `${trimmed}/graphql`;
  }

  if (trimmed.endsWith('/accounts')) {
    return `${trimmed}/${partnerAccountUuid}/graphql`;
  }

  return `${trimmed}/accounts/${partnerAccountUuid}/graphql`;
};

/**
 * Creates a BigCommerce Unified Billing GraphQL API client.
 *
 * The client is a thin wrapper around the partner-level GraphQL endpoint.
 * All identifier translation (store hash → URN, product ID → URN) is handled
 * internally so callers work with plain strings.
 *
 * Pass `env` and `fetchImpl` overrides in tests to avoid process.env coupling
 * and real network requests.
 */
export function createBigCommerceBillingClient({
  env = process.env,
  fetchImpl,
}: BigCommerceBillingClientOptions = {}): BillingClient {
  /**
   * Sends a GraphQL request to the BigCommerce Unified Billing API.
   *
   * Reads credentials from `env` on every call so that env var changes
   * (e.g. in tests) are reflected without recreating the client. Throws
   * `BigCommerceBillingError` for both HTTP-level and GraphQL-level errors.
   */
  async function postGraphQl<TData>(
    query: string,
    variables: Record<string, unknown>,
  ): Promise<TData> {
    const partnerAccountUuid = getRequiredEnv(env, 'BC_PARTNER_ACCOUNT_UUID');
    const token = getRequiredEnv(env, 'BC_ACCOUNT_API_TOKEN');
    const apiBaseUrl = env.BC_UNIFIED_BILLING_API_URL ?? 'https://api.bigcommerce.com';
    const activeFetch = fetchImpl ?? globalThis.fetch;
    const response = await activeFetch(buildGraphQlUrl(apiBaseUrl, partnerAccountUuid), {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Auth-Token': token,
      },
      body: JSON.stringify({ query, variables }),
    });

    const payload = await response.json() as GraphQlResponse<TData>;

    if (!response.ok) {
      throw createHttpError(response.status, payload.errors?.[0]?.message ?? 'BigCommerce billing request failed.');
    }

    if (payload.errors && payload.errors.length > 0) {
      throw createHttpError(502, payload.errors[0]?.message ?? 'BigCommerce billing request failed.');
    }

    if (!payload.data) {
      throw createHttpError(502, 'BigCommerce billing response was missing data.');
    }

    return payload.data;
  }

  return {
    /**
     * Creates a BigCommerce checkout session for a new or upgraded subscription.
     *
     * Translates the flat `BillingCheckoutItemInput` into the nested GraphQL
     * `CreateCheckoutInput` shape, applying URN conversions for the account,
     * product, and scope. The returned `checkoutUrl` is the BC-hosted payment
     * page the merchant navigates to in order to complete the transaction.
     *
     * `subscriptionId` is included in the request only when upgrading an
     * existing subscription — omitting it for new checkouts is intentional.
     */
    async createCheckout(input: BillingCheckoutItemInput): Promise<BillingCheckout> {
      const applicationId = getRequiredEnv(env, 'BC_APPLICATION_ID');

      const data = await postGraphQl<{
        checkout?: {
          createCheckout?: {
            checkout?: {
              checkoutUrl?: string;
              id?: string;
              items?: {
                edges?: Array<{ node?: { subscriptionId?: string | null } | null }> | null;
              } | null;
              status?: string;
            } | null;
          } | null;
        } | null;
      }>(CREATE_CHECKOUT_MUTATION, {
        checkout: {
          accountId: toAccountId(input.accountId),
          items: [{
            product: {
              id: toProductId(applicationId),
              type: 'APPLICATION',
              productLevel: input.productLevel,
            },
            scope: {
              id: toScopeId(input.scopeId),
              type: input.scopeType,
            },
            pricingPlan: {
              interval: input.interval,
              price: {
                currencyCode: input.currencyCode,
                value: input.price,
              },
              ...(input.trialDays !== undefined ? { trialDays: input.trialDays } : {}),
            },
            description: input.description,
            redirectUrl: input.redirectUrl,
            ...(input.subscriptionId ? { subscriptionId: input.subscriptionId } : {}),
          }],
        },
      });

      const checkout = data.checkout?.createCheckout?.checkout;

      if (!checkout?.id || !checkout.checkoutUrl || !checkout.status) {
        throw createHttpError(502, 'BigCommerce checkout response was incomplete.');
      }

      return {
        checkoutId: checkout.id,
        checkoutUrl: checkout.checkoutUrl,
        status: checkout.status,
        subscriptionId: checkout.items?.edges?.[0]?.node?.subscriptionId ?? null,
      };
    },

    /**
     * Returns all active (and recently cancelled) subscriptions for the given store.
     *
     * Filters by both the application product ID and the store scope so results
     * are always scoped to this app — the partner-level API can see subscriptions
     * across all apps, making the `productId` filter critical for correctness.
     *
     * Nodes with any required field missing are silently dropped rather than
     * throwing, so a partially-populated BC response doesn't break the caller.
     * `normalizeMoneyValue` is applied to `pricePerInterval.value` because BC
     * returns it as a string in some API versions despite the schema saying number.
     */
    async listSubscriptionsByStore(storeHash: string): Promise<BillingSubscription[]> {
      const applicationId = getRequiredEnv(env, 'BC_APPLICATION_ID');

      const data = await postGraphQl<{
        account?: {
          subscriptions?: {
            edges?: Array<{
              node?: {
                accountId?: string;
                activationDate?: string;
                billingInterval?: BillingSubscription['billingInterval'];
                currentPeriodEnd?: string | null;
                id?: string;
                pricePerInterval?: {
                  currencyCode?: string;
                  value?: number | string;
                } | null;
                product?: {
                  id?: string;
                  productLevel?: string;
                } | null;
                scope?: {
                  id?: string;
                } | null;
                status?: BillingSubscription['status'];
                updatedAt?: string;
              } | null;
            }> | null;
          } | null;
        } | null;
      }>(LIST_SUBSCRIPTIONS_QUERY, {
        filters: {
          productId: toProductId(applicationId),
          productType: 'APPLICATION',
          scopeId: toScopeId(storeHash),
          scopeType: 'STORE',
        },
      });

      return (data.account?.subscriptions?.edges ?? [])
        .map((edge) => edge?.node)
        .filter((node): node is NonNullable<typeof node> =>
          Boolean(
            node?.id &&
            node.accountId &&
            node.activationDate &&
            node.billingInterval &&
            node.pricePerInterval &&
            node.product?.productLevel !== undefined &&
            node.scope?.id &&
            node.status &&
            node.updatedAt,
          ),
        )
        .map((node) => ({
          accountId: node.accountId!,
          activationDate: node.activationDate!,
          billingInterval: node.billingInterval!,
          currentPeriodEnd: node.currentPeriodEnd ?? null,
          id: node.id!,
          pricePerInterval: {
            currencyCode: node.pricePerInterval?.currencyCode ?? 'USD',
            value: normalizeMoneyValue(node.pricePerInterval?.value),
          },
          productLevel: node.product?.productLevel || 'free',
          scopeId: extractStoreHash(node.scope?.id ?? storeHash),
          status: node.status!,
          updatedAt: node.updatedAt!,
        }));
    },

    /**
     * Cancels a BigCommerce subscription by its full subscription ID.
     *
     * The subscription remains active until the end of the current billing period;
     * cancellation is not immediate. Returns the canonical `subscriptionId` and
     * the `cancelledAt` timestamp as confirmed by BigCommerce.
     */
    async cancelSubscription(subscriptionId: string): Promise<{ cancelledAt: string; subscriptionId: string }> {
      const data = await postGraphQl<{
        subscription?: {
          cancelSubscription?: {
            cancelledAt?: string;
            subscriptionId?: string;
          } | null;
        } | null;
      }>(CANCEL_SUBSCRIPTION_MUTATION, {
        subscription: { id: subscriptionId },
      });

      const result = data.subscription?.cancelSubscription;

      if (!result?.subscriptionId || !result.cancelledAt) {
        throw createHttpError(502, 'BigCommerce cancel response was incomplete.');
      }

      return {
        cancelledAt: result.cancelledAt,
        subscriptionId: result.subscriptionId,
      };
    },
  };
}

export const bigcommerceBillingClient = createBigCommerceBillingClient();
