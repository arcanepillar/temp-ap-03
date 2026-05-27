export type PlanTier = 'free' | 'starter' | 'pro' | 'plus';
export type BillingStatus = 'active' | 'cancelled' | 'past_due' | 'trialing' | 'suspended';

export interface PlanInfo {
  tier: PlanTier;
  duplicateCount: number;
  limit: number;
  remaining: number;
  channelCount: number;
  lockedChannelId: number | null;       // free plan: channel locked after first duplication
  activatedChannelIds: number[];        // paid plan: explicit allowlist; empty = not yet configured
  billingStatus: BillingStatus;
  cancelScheduledAt?: string | null;
  currentPeriodEnd?: string | null;
}

export interface PlanFeatures {
  maxDuplications: number;
  selectiveWidgets: boolean;
  dragDrop: boolean;
  rearrange: boolean;
  multiDestination: boolean; // Plus: copy to multiple destination pages at once
  maxChannels: number | null; // null = unlimited
}

export interface CreateDuplicationLog {
  storeHash: string;
  channelId: number;
  sourceTemplate: string;
  sourceEntity?: string | null;
  sourceLabel?: string | null;
  destTemplate: string;
  destEntity?: string | null;
  destLabel?: string | null;
  widgetsCopied: number;
  mode: 'full' | 'selective';
  status: 'success' | 'failed';
  errorMessage?: string | null;
}
