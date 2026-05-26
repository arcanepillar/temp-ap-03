/**
 * @module use-billing-actions
 *
 * Encapsulates all mutating billing API calls in a single hook. Each action
 * sets `pendingAction` while in flight so the UI can disable controls and
 * show appropriate loading states without each call-site tracking its own
 * local state.
 *
 * After any action that changes billing or plan data the hook invalidates the
 * relevant SWR caches so the UI reflects the new state without a page reload.
 */
import { useState } from 'react';
import { useSWRConfig } from 'swr';
import type { CheckoutRequestBody, ScheduleChangeRequestBody } from '@/types';

/**
 * Union of all in-flight billing action names, or null when idle.
 * Components use this to selectively disable and label buttons.
 */
type PendingAction =
    | 'activate-free-channel'
    | 'apply-scheduled-change'
    | 'cancel'
    | 'cancel-scheduled-change'
    | 'clear-pending-checkout'
    | 'checkout'
    | 'save-channels'
    | 'schedule-change'
    | null;

/**
 * Tries to parse a server error message from a JSON response body.
 * Falls back to the provided `fallback` string if the body is not JSON or
 * does not contain a recognizable error field, ensuring the UI always has
 * a displayable message.
 */
async function readErrorMessage(response: Response, fallback: string) {
    try {
        const payload = await response.json() as { error?: string; message?: string };
        return payload.error ?? payload.message ?? fallback;
    } catch {
        return fallback;
    }
}

/**
 * Hook that exposes all billing mutation actions together with a single
 * `pendingAction` discriminant. Centralising mutations here avoids duplicating
 * error handling, SWR invalidation, and loading-state wiring across every
 * billing-adjacent component.
 */
export function useBillingActions() {
    const { mutate } = useSWRConfig();
    const [pendingAction, setPendingAction] = useState<PendingAction>(null);

    /**
     * Invalidates both /api/plan and /api/billing/status after any action that
     * changes billing state. Parallelised to minimise the UI flash.
     */
    const refreshBillingState = async () => {
        await Promise.all([
            mutate('/api/plan'),
            mutate('/api/billing/status'),
        ]);
    };

    /**
     * Navigates directly to a pre-existing checkout URL, e.g. when a pending
     * checkout is resumed from the billing page. Sets pendingAction so the
     * button spinner appears while the browser is loading the checkout page.
     */
    const continueCheckout = (checkoutUrl: string) => {
        setPendingAction('checkout');
        window.location.assign(checkoutUrl);
    };

    /**
     * Creates a new Unified Billing checkout session via POST /api/billing/checkout
     * and navigates the browser to the returned checkout URL.
     * Throws on any non-2xx response so the caller can surface the error in a toast.
     */
    const startCheckout = async (body: CheckoutRequestBody) => {
        setPendingAction('checkout');
        try {
            const response = await fetch('/api/billing/checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });

            if (!response.ok) {
                throw new Error(await readErrorMessage(response, 'Failed to start checkout.'));
            }

            const payload = await response.json() as { checkoutUrl?: string };

            if (!payload.checkoutUrl) {
                throw new Error('Billing checkout URL was missing.');
            }

            window.location.assign(payload.checkoutUrl);
        } finally {
            setPendingAction(null);
        }
    };

    /**
     * Applies a previously scheduled downgrade or channel-reduction that has
     * passed its effective date. The server creates a new checkout so BC can
     * process the updated subscription amount.
     */
    const applyScheduledChange = async () => {
        setPendingAction('apply-scheduled-change');
        try {
            const response = await fetch('/api/billing/apply-scheduled-change', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
            });

            if (!response.ok) {
                throw new Error(await readErrorMessage(response, 'Failed to apply the scheduled billing change.'));
            }

            const payload = await response.json() as { checkoutUrl?: string };

            if (!payload.checkoutUrl) {
                throw new Error('Billing checkout URL was missing.');
            }

            window.location.assign(payload.checkoutUrl);
        } finally {
            setPendingAction(null);
        }
    };

    /**
     * Schedules a downgrade or channel removal to take effect at the end of the
     * current billing period. Returns the effective date so the UI can surface a
     * human-readable confirmation without re-fetching immediately.
     */
    const scheduleChange = async (body: ScheduleChangeRequestBody) => {
        setPendingAction('schedule-change');
        try {
            const response = await fetch('/api/billing/schedule-change', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });

            if (!response.ok) {
                throw new Error(await readErrorMessage(response, 'Failed to schedule billing change.'));
            }

            await refreshBillingState();
            return await response.json() as { effectiveAt?: string; kind?: string };
        } finally {
            setPendingAction(null);
        }
    };

    /**
     * Cancels the active subscription via BigCommerce Unified Billing. The merchant
     * keeps paid access until the end of the current period; the plan record is
     * updated immediately via the SWR refresh.
     */
    const cancelSubscription = async () => {
        setPendingAction('cancel');
        try {
            const response = await fetch('/api/billing/cancel', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
            });

            if (!response.ok) {
                throw new Error(await readErrorMessage(response, 'Failed to cancel subscription.'));
            }

            await refreshBillingState();
            return await response.json() as { cancelledAt?: string; subscriptionId?: string };
        } finally {
            setPendingAction(null);
        }
    };

    /**
     * Cancels a pending_effective_date billing change before it fires. Refreshes
     * billing state so the scheduled-change banner disappears from the UI.
     */
    const cancelScheduledChange = async () => {
        setPendingAction('cancel-scheduled-change');
        try {
            const response = await fetch('/api/billing/cancel-scheduled-change', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
            });

            if (!response.ok) {
                throw new Error(await readErrorMessage(response, 'Failed to cancel the scheduled change.'));
            }

            await refreshBillingState();
            return await response.json() as { cancelled?: boolean; changeId?: number };
        } finally {
            setPendingAction(null);
        }
    };

    /**
     * Abandons a stalled pending_checkout record so the merchant can start a fresh
     * checkout. Needed when a previous checkout opened but never completed (e.g. the
     * tab was closed mid-flow) and BC did not deliver a webhook to clean it up.
     */
    const clearPendingCheckout = async () => {
        setPendingAction('clear-pending-checkout');
        try {
            const response = await fetch('/api/billing/clear-pending-checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
            });

            if (!response.ok) {
                throw new Error(await readErrorMessage(response, 'Failed to clear the pending checkout.'));
            }

            await refreshBillingState();
            return await response.json() as { changeId?: number; cleared?: boolean };
        } finally {
            setPendingAction(null);
        }
    };

    /**
     * Locks the free plan to a specific channel chosen by the merchant. Free plans
     * may only operate on one channel; once locked the selection cannot be changed
     * without upgrading.
     */
    const activateFreeChannel = async (channelId: number) => {
        setPendingAction('activate-free-channel');
        try {
            const response = await fetch('/api/billing/free-channel', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ channelId }),
            });

            if (!response.ok) {
                throw new Error(await readErrorMessage(response, 'Failed to set free channel.'));
            }

            await refreshBillingState();
            return await response.json() as { lockedChannelId?: number };
        } finally {
            setPendingAction(null);
        }
    };

    /**
     * Updates the explicit paid-plan channel allowlist. Can only reduce the current
     * selection — adding new channels requires a checkout. The server enforces this
     * constraint; this function propagates the error to the caller if violated.
     */
    const saveActivatedChannels = async (channelIds: number[]) => {
        setPendingAction('save-channels');
        try {
            const response = await fetch('/api/bc/channels/activate', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ channelIds }),
            });

            if (!response.ok) {
                throw new Error(await readErrorMessage(response, 'Failed to save channel selection.'));
            }

            await refreshBillingState();
            return await response.json() as { activatedChannelIds?: number[] };
        } finally {
            setPendingAction(null);
        }
    };

    return {
        activateFreeChannel,
        applyScheduledChange,
        cancelScheduledChange,
        cancelSubscription,
        clearPendingCheckout,
        continueCheckout,
        pendingAction,
        saveActivatedChannels,
        scheduleChange,
        startCheckout,
    };
}
