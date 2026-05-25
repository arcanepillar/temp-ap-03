export type PlanTier = 'free' | 'starter' | 'pro' | 'plus';
export type BillingStatus = 'active' | 'cancelled' | 'past_due' | 'trialing' | 'suspended';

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

export interface PlanFeatures {
  maxChannels: number | null;
  /** Maximum number of templates a store can have enabled at once. null = unlimited. */
  maxEnabledTemplates: number | null;
  /** Pro+: access to templates with minTier="pro". */
  premiumTemplates: boolean;
  /** Pro+: one-click page template install feature. */
  pageTemplates: boolean;
  placementHistory: boolean;   // Starter+: placement audit log
}
