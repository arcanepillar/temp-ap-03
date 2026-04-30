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
  merchantTemplates: boolean;  // Plus+: upload own widget templates
  placementHistory: boolean;   // Starter+: placement audit log
}
