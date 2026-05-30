/** Canvas plan tiers in ascending order. */
export type PlanTier = 'free' | 'starter' | 'growth' | 'pro' | 'agency';

export type BillingStatus = 'active' | 'cancelled' | 'past_due' | 'trialing' | 'suspended';

export interface PlanInfo {
    tier: PlanTier;
    billingStatus: BillingStatus;
    cancelScheduledAt?: string | null;
    currentPeriodEnd?: string | null;
    /** Maximum number of editor-managed pages (null = unlimited fair use). */
    maxPages: number | null;
    /** Media storage quota in bytes (null = no uploads). */
    mediaQuotaBytes: number | null;
    /** Maximum number of saved page revisions per page (0 = none). */
    maxRevisions: number;
}

/**
 * Feature entitlement matrix per plan tier.
 * Used server-side to gate actions and client-side to gate UI affordances.
 */
export interface PlanFeatures {
    /** Maximum pages the store may manage with the editor. null = fair-use unlimited. */
    maxPages: number | null;
    /** Media library uploads allowed. */
    mediaUploads: boolean;
    /** Allowed media storage in bytes. 0 = none. */
    mediaQuotaBytes: number;
    /** Access to BC product/category/brand blocks. */
    bcProductBlocks: boolean;
    /** Number of page revisions retained per page. 0 = none. */
    maxRevisions: number;
    /** Custom HTML block available. */
    customHtml: boolean;
    /** Reusable custom block library. */
    customBlocks: boolean;
    /** Remove "Built with Canvas" badge from published pages. */
    removeBadge: boolean;
}
