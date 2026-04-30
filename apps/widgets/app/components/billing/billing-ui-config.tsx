import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import type { PlanTier } from '@/types';

/**
 * Shared display constants and formatting helpers for the routed billing page.
 */

export const TIER_LABELS: Record<string, string> = {
    free: 'Free',
    starter: 'Starter',
    pro: 'Pro',
    plus: 'Plus',
};

export const TIER_VARIANTS: Record<string, 'default' | 'secondary' | 'outline'> = {
    free: 'outline',
    starter: 'secondary',
    pro: 'default',
    plus: 'default',
};

export const STATUS_ICON: Record<string, React.ReactNode> = {
    active: <CheckCircle2 className="size-4 text-green-500" />,
    cancelled: <XCircle className="size-4 text-muted-foreground" />,
    past_due: <XCircle className="size-4 text-destructive" />,
    suspended: <XCircle className="size-4 text-destructive" />,
    trialing: <Clock className="size-4 text-yellow-500" />,
};

export const TIER_RANK: Record<string, number> = { free: 0, starter: 1, pro: 2, plus: 3 };

export const PAID_TIERS: Exclude<PlanTier, 'free'>[] = ['starter', 'pro', 'plus'];

export const PLAN_FEATURES: Record<string, string[]> = {
    free: ['5 total duplications', '1 channel', 'Full page copy'],
    starter: ['Unlimited duplications', 'Multi-channel add-ons', 'Duplication history'],
    pro: ['Everything in Starter', 'Selective widget copy', 'Drag-and-drop reorder'],
    plus: ['Everything in Pro', 'Multi-page destinations', 'Per-page save progress'],
};

export const formatPrice = (price: number) =>
    price % 1 === 0 ? price.toFixed(0) : price.toFixed(2);

export const fmt = (price: number) =>
    price === 0 ? 'Free' : `$${formatPrice(price)}/mo`;

export const formatDate = (date?: string | null) =>
    date ? new Date(date).toLocaleDateString() : null;

export const sameIds = (left: number[], right: number[]) =>
    left.length === right.length && left.every((value, index) => value === right[index]);
