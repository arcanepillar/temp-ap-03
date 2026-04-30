import useSWR from 'swr';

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
