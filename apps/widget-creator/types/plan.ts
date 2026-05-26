/**
 * @module types/plan
 *
 * Plan tier, billing status, and entitlement types for Widget Creator. Used across server
 * routes, the reconcile service, and all UI components that gate features on plan tier.
 */

/** The four plan tiers in ascending order of capability. Free is the default for all new installs. */
export type PlanTier = 'free' | 'starter' | 'pro' | 'plus';
/** Normalized lowercase billing status values stored in the DB and returned by the `/api/billing/status` route. */
export type BillingStatus = 'active' | 'cancelled' | 'past_due' | 'trialing' | 'suspended';

/**
 * Plan state snapshot returned by `GET /api/plan`. Used by `usePlan` as the primary
 * client-side entitlement source — all feature gates read from this type.
 */
export interface PlanInfo {
  storeHash: string;
  isAdmin: boolean;
  tier: PlanTier;
  channelCount: number;
  lockedChannelId: number | null;
  activatedChannelIds: number[];
  billingStatus: BillingStatus;
  cancelScheduledAt?: string | null;
  currentPeriodEnd?: string | null;
}

/**
 * Derived feature entitlement flags resolved from a `PlanTier` by the plan enforcer.
 * `null` means unlimited (e.g. maxChannels on paid plans with channel add-ons).
 * The `merchantTemplates` flag is a compatibility shim while the UI refactor is in progress.
 */
export interface PlanFeatures {
  maxChannels: number | null;
  maxPublishedTemplates: number;
  versionHistoryLimit: number;
  importExport: boolean;
  rollback: boolean;
  merchantTemplates: boolean;  // Compatibility flag while the copied Widgets UI is reshaped.
  placementHistory: boolean;   // Starter+: placement audit log
}
