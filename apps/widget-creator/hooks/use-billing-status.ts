/**
 * @module use-billing-status
 *
 * SWR hook for the billing status endpoint. Returns the full billing snapshot
 * including tier, subscription id, pending change, pricing breakdown, and dates.
 */
import useSWR from 'swr';

/**
 * Shape returned by GET /api/billing/status. Mirrors the server-side response
 * object so the billing UI and billing-state hook can be typed without hitting
 * the database directly from the client.
 */
export interface BillingStatus {
    activatedChannelIds: number[];
    cancelScheduledAt: string | null;
    channelCount: number;
    currentPeriodEnd: string | null;
    pendingChange: {
        checkoutUrl: string | null;
        effectiveAt: string | null;
        kind: string;
        status: string;
        targetChannelIds: number[];
        targetTier: string | null;
    } | null;
    tier: string;
    billingStatus: string;
    subscriptionId: string | null;
    trialEndsAt: string | null;
    pricing: {
        basePrice: number;
        addonPricePerChannel: number;
        extraChannels: number;
        monthlyTotal: number;
    };
}

const fetcher = (url: string) => fetch(url).then((r) => r.json());

/**
 * SWR wrapper for the billing page. Billing state changes only through webhooks or
 * explicit upgrades, so the default SWR revalidation behavior is sufficient here.
 */
export function useBillingStatus() {
    return useSWR<BillingStatus>('/api/billing/status', fetcher);
}
