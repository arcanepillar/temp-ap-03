import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bigcommerceBillingClient } from '@/lib/services/billing/bigcommerce';

describe('bigcommerceBillingClient', () => {
    const fetchMock = vi.fn();

    beforeEach(() => {
        vi.stubEnv('BC_ACCOUNT_API_TOKEN', 'test-token');
        vi.stubEnv('BC_APPLICATION_ID', 'app-123');
        vi.stubEnv('BC_PARTNER_ACCOUNT_UUID', 'partner-uuid');
        vi.stubEnv('BC_UNIFIED_BILLING_API_URL', 'https://billing.example.test');
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
        fetchMock.mockReset();
    });

    it('creates checkouts against the configured billing endpoint', async () => {
        fetchMock.mockResolvedValueOnce(
            new Response(JSON.stringify({
                data: {
                    checkout: {
                        createCheckout: {
                            checkout: {
                                id: 'checkout-1',
                                status: 'PENDING',
                                checkoutUrl: 'https://example.test/checkout-1',
                                items: {
                                    edges: [{ node: { subscriptionId: 'sub-1' } }],
                                },
                            },
                        },
                    },
                },
            }), { status: 200 }),
        );

        const checkout = await bigcommerceBillingClient.createCheckout({
            accountId: 'merchant-uuid',
            currencyCode: 'USD',
            description: 'Pro plan for 2 channels',
            interval: 'MONTH',
            price: 73.5,
            productLevel: 'pro',
            redirectUrl: 'https://app.example.com/api/billing/return?nonce=1',
            scopeId: 'abc123',
            scopeType: 'STORE',
            subscriptionId: 'sub-1',
        });

        expect(checkout).toEqual({
            checkoutId: 'checkout-1',
            checkoutUrl: 'https://example.test/checkout-1',
            status: 'PENDING',
            subscriptionId: 'sub-1',
        });
        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('https://billing.example.test/accounts/partner-uuid/graphql');
        expect(options?.headers?.['X-Auth-Token']).toBe('test-token');
        expect(JSON.parse(String(options?.body))).toMatchObject({
            variables: {
                checkout: {
                    accountId: 'bc/account/account/merchant-uuid',
                    items: [
                        {
                            product: {
                                id: 'bc/account/product/app-123',
                                productLevel: 'pro',
                                type: 'APPLICATION',
                            },
                            scope: {
                                id: 'bc/account/scope/abc123',
                                type: 'STORE',
                            },
                            pricingPlan: {
                                interval: 'MONTH',
                                price: { currencyCode: 'USD', value: 73.5 },
                            },
                            description: 'Pro plan for 2 channels',
                            subscriptionId: 'sub-1',
                        },
                    ],
                },
            },
        });
    });

    it('lists subscriptions filtered to the store and app', async () => {
        fetchMock.mockResolvedValueOnce(
            new Response(JSON.stringify({
                data: {
                    account: {
                        subscriptions: {
                            edges: [{
                                node: {
                                    id: 'sub-1',
                                    accountId: 'merchant-uuid',
                                    activationDate: '2026-04-16T00:00:00.000Z',
                                    billingInterval: 'MONTH',
                                    currentPeriodEnd: '2026-05-16T00:00:00.000Z',
                                    status: 'ACTIVE',
                                    scope: { id: 'bc/account/scope/abc123', type: 'STORE' },
                                    product: { id: 'app-123', type: 'APPLICATION', productLevel: 'pro' },
                                    pricePerInterval: { value: '73.5', currencyCode: 'USD' },
                                    updatedAt: '2026-04-16T01:00:00.000Z',
                                },
                            }],
                        },
                    },
                },
            }), { status: 200 }),
        );

        await expect(bigcommerceBillingClient.listSubscriptionsByStore('abc123')).resolves.toEqual([
            {
                accountId: 'merchant-uuid',
                activationDate: '2026-04-16T00:00:00.000Z',
                billingInterval: 'MONTH',
                currentPeriodEnd: '2026-05-16T00:00:00.000Z',
                id: 'sub-1',
                pricePerInterval: { value: 73.5, currencyCode: 'USD' },
                productLevel: 'pro',
                scopeId: 'abc123',
                status: 'ACTIVE',
                updatedAt: '2026-04-16T01:00:00.000Z',
            },
        ]);

        expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
            variables: {
                filters: {
                    productId: 'bc/account/product/app-123',
                    productType: 'APPLICATION',
                    scopeId: 'bc/account/scope/abc123',
                    scopeType: 'STORE',
                },
            },
        });
    });

    it('surfaces GraphQL errors as route-safe HTTP errors', async () => {
        fetchMock.mockResolvedValueOnce(
            new Response(JSON.stringify({
                errors: [{ message: 'Scope does not belong to account.' }],
            }), { status: 422 }),
        );

        await expect(bigcommerceBillingClient.listSubscriptionsByStore('abc123')).rejects.toMatchObject({
            message: 'Scope does not belong to account.',
            status: 422,
        });
    });
});
