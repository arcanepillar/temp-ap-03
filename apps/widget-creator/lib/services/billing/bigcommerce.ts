/**
 * @module services/billing/bigcommerce
 *
 * Re-exports the BigCommerce Unified Billing API client from the shared package.
 * Route handlers and reconcile services import the client from here rather than
 * directly from @arcane/bigcommerce-billing so this module can be mocked in tests
 * without patching node_modules.
 *
 * `bigcommerceBillingClient` is a singleton configured from BC_BILLING_API_* env vars.
 * `createBigCommerceBillingClient` is exposed for testing with custom configuration.
 */
export {
    bigcommerceBillingClient,
    createBigCommerceBillingClient,
} from '@arcane/bigcommerce-billing';
