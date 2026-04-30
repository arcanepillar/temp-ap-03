import type { BillingCheckout, BillingCheckoutItemInput, BillingSubscription } from '@/types';

export interface BillingClient {
    cancelSubscription(subscriptionId: string): Promise<{ cancelledAt: string; subscriptionId: string }>;
    createCheckout(input: BillingCheckoutItemInput): Promise<BillingCheckout>;
    listSubscriptionsByStore(storeHash: string): Promise<BillingSubscription[]>;
}
