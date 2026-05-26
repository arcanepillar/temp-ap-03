/**
 * @module billing-ui-config
 *
 * Presentational constants and formatting helpers for the billing page. Extracted from
 * the page component to keep pure display logic out of the render tree and to allow
 * imports in tests without mounting React components.
 */
import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import { TIER_LABELS } from '@/lib/billing/catalog';

export { TIER_LABELS };

/** Maps plan tier keys to shadcn/ui Badge variants for visual tier differentiation. */
export const TIER_VARIANTS: Record<string, 'default' | 'secondary' | 'outline'> = {
    free: 'outline',
    starter: 'secondary',
    pro: 'default',
    plus: 'default',
};

/** Maps billing status strings to their inline status icon elements. */
export const STATUS_ICON: Record<string, React.ReactNode> = {
    active: <CheckCircle2 className="size-4 text-green-500" />,
    cancelled: <XCircle className="size-4 text-muted-foreground" />,
    past_due: <XCircle className="size-4 text-destructive" />,
    suspended: <XCircle className="size-4 text-destructive" />,
    trialing: <Clock className="size-4 text-yellow-500" />,
};

/** Formats a price to a whole number when it has no fractional part, or 2 decimal places otherwise. */
export const formatPrice = (price: number) =>
    price % 1 === 0 ? price.toFixed(0) : price.toFixed(2);

/** Returns `'Free'` for zero-price plans or a `$N/mo` string for paid plans. */
export const fmt = (price: number) =>
    price === 0 ? 'Free' : `$${formatPrice(price)}/mo`;

/** Formats a date string to a locale-appropriate short date, or null when the value is absent. */
export const formatDate = (date?: string | null) =>
    date ? new Date(date).toLocaleDateString() : null;
