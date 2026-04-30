import { createHttpError } from '@/lib/http';
import type { BillingCheckout, BillingCheckoutItemInput, BillingSubscription } from '@/types';
import type { BillingClient } from './client';

// ---------------------------------------------------------------------------
// Global ID helpers — real BC Unified Billing API uses namespaced IDs.
// These helpers format outgoing IDs and extract raw values from incoming ones.
// ---------------------------------------------------------------------------

const toScopeId   = (hash: string) => `bc/account/scope/${hash}`;
const toProductId = (id: string)   => `bc/account/product/${id}`;
const toAccountId = (uuid: string) => `bc/account/account/${uuid}`;

const extractStoreHash = (scopeId: string) =>
    scopeId.startsWith('bc/account/scope/') ? scopeId.slice('bc/account/scope/'.length) : scopeId;

// ---------------------------------------------------------------------------
// GraphQL queries / mutations — match the real BC Postman collection exactly.
// ---------------------------------------------------------------------------

const CREATE_CHECKOUT_MUTATION = `
mutation ($checkout: CreateCheckoutInput!) {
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
query ($filters: SubscriptionFiltersInput) {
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
mutation ($subscription: CancelSubscriptionInput!) {
  subscription {
    cancelSubscription(input: $subscription) {
      subscriptionId
      cancelledAt
    }
  }
}
`;

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

type GraphQlResponse<T> = {
    data?: T;
    errors?: Array<{ message?: string }>;
};

const getRequiredEnv = (name: string) => {
    const value = process.env[name];
    if (!value) throw new Error(`Missing required environment variable: ${name}`);
    return value;
};

async function postGraphQl<TData>(
    query: string,
    variables: Record<string, unknown>,
): Promise<TData> {
    const partnerAccountUuid = getRequiredEnv('BC_PARTNER_ACCOUNT_UUID');
    const token = getRequiredEnv('BC_ACCOUNT_API_TOKEN');
    const apiBaseUrl = process.env.BC_UNIFIED_BILLING_API_URL ?? 'https://api.bigcommerce.com';
    const response = await fetch(`${apiBaseUrl}/accounts/${partnerAccountUuid}/graphql`, {
        method: 'POST',
        headers: {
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

const normalizeMoneyValue = (value: number | string | null | undefined) => {
    if (typeof value === 'number') return value;
    if (typeof value === 'string') return Number(value);
    return 0;
};

// ---------------------------------------------------------------------------
// Client implementation
// ---------------------------------------------------------------------------

export const bigcommerceBillingClient: BillingClient = {
    async createCheckout(input: BillingCheckoutItemInput): Promise<BillingCheckout> {
        const applicationId = getRequiredEnv('BC_APPLICATION_ID');

        // Real BC API: items array format with globally namespaced IDs.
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
                items: [
                    {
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
                    },
                ],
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

    async listSubscriptionsByStore(storeHash: string): Promise<BillingSubscription[]> {
        const applicationId = getRequiredEnv('BC_APPLICATION_ID');

        // Filters use namespaced IDs.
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
                // productLevel can be an empty string in real BC responses — treat "" as 'free'.
                productLevel: node.product?.productLevel || 'free',
                // Always extract raw store hash from the namespaced scope ID.
                scopeId: extractStoreHash(node.scope?.id ?? storeHash),
                status: node.status!,
                updatedAt: node.updatedAt!,
            }));
    },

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
