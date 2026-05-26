'use client';

import { useState } from 'react';
import { X, AlertTriangle, Clock, Ban } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useBillingStatus } from '@/hooks/use-billing-status';
import { useSession } from '@/context/session';
import { useRouter } from '@/lib/navigation';

/**
 * Computes the number of whole days between now and a future date string.
 * Returns null when the date is unparseable, missing, or already in the past.
 */
function daysUntil(dateStr: string | null | undefined): number | null {
    if (!dateStr) return null;
    const ms = new Date(dateStr).getTime() - Date.now();
    if (ms <= 0) return null;
    return Math.ceil(ms / (1000 * 60 * 60 * 24));
}

/**
 * Thin dismissible banner rendered in the feature layout when the store's billing
 * state requires merchant attention: trial expiry, scheduled cancellation, or
 * payment failure. Reads from `useBillingStatus()` — no extra SWR keys since the
 * billing status is already fetched by the billing page in the background.
 *
 * Priority order: past_due > scheduled cancellation > trialing.
 * Dismissed state is persisted to sessionStorage keyed by billing status so it
 * survives route changes within the same tab but resets on new sessions. A change
 * in billing status (e.g. new cancellation date) automatically un-dismisses the banner.
 */
export function BillingStatusBanner() {
    const { data: billing } = useBillingStatus();
    const { withContext } = useSession();
    const router = useRouter();

    // Derive key before any early returns — hooks must be called unconditionally.
    const bannerKey = `billing-banner-dismissed-${billing?.billingStatus ?? 'none'}-${billing?.cancelScheduledAt ?? ''}`;
    const [dismissed, setDismissed] = useState(() => {
        try { return sessionStorage.getItem(bannerKey) === '1'; } catch { return false; }
    });

    if (!billing) return null;

    const { billingStatus, cancelScheduledAt, currentPeriodEnd } = billing;

    const dismiss = () => {
        try { sessionStorage.setItem(bannerKey, '1'); } catch { /* storage blocked */ }
        setDismissed(true);
    };

    if (dismissed) return null;

    let message: string | null = null;
    let ctaLabel: string | null = null;
    let ctaPath: string | null = null;
    let variant: 'warning' | 'destructive' = 'warning';
    let Icon = Clock;

    if (billingStatus === 'past_due') {
        message = 'Payment failed. Update your payment method to avoid losing access.';
        ctaLabel = 'Go to Billing';
        ctaPath = '/billing';
        variant = 'destructive';
        Icon = AlertTriangle;
    } else if (cancelScheduledAt) {
        const cancelDate = new Date(cancelScheduledAt).toLocaleDateString();
        message = `Your subscription is cancelled and ends on ${cancelDate}.`;
        ctaLabel = 'Reactivate';
        ctaPath = '/billing';
        Icon = Ban;
    } else if (billingStatus === 'trialing') {
        const days = daysUntil(currentPeriodEnd);
        message =
            days !== null
                ? `Your trial ends in ${days} day${days === 1 ? '' : 's'}. Upgrade to keep access.`
                : 'Your trial is ending soon. Upgrade to keep access.';
        ctaLabel = 'Upgrade';
        ctaPath = '/billing';
        Icon = Clock;
    }

    if (!message) return null;

    const navTo = (path: string) => {
        const nav = withContext(path);
        const qs = nav.query ? '?' + new URLSearchParams(nav.query as Record<string, string>).toString() : '';
        router.push(nav.pathname + qs);
    };

    const isDestructive = variant === 'destructive';

    return (
        <div
            className={
                isDestructive
                    ? 'flex shrink-0 items-center gap-3 border-b border-destructive/30 bg-destructive/10 px-4 py-2.5 text-destructive'
                    : 'flex shrink-0 items-center gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300'
            }
        >
            <Icon className="size-3.5 shrink-0" />
            <p className="flex-1 text-xs">{message}</p>
            {ctaLabel && ctaPath && (
                <Button
                    size="sm"
                    variant={isDestructive ? 'destructive' : 'outline'}
                    className="h-6 px-2 text-xs"
                    onClick={() => navTo(ctaPath!)}
                >
                    {ctaLabel}
                </Button>
            )}
            <button
                aria-label="Dismiss"
                className="shrink-0 rounded p-0.5 opacity-60 transition-opacity hover:opacity-100"
                onClick={dismiss}
            >
                <X className="size-3.5" />
            </button>
        </div>
    );
}
