/**
 * @module use-billing-actions
 * Exposes all billing mutation callbacks used by the billing page.
 *
 * Each action wraps a single API call, manages a `pendingAction` sentinel to
 * gate UI affordances (e.g. disable buttons during inflight requests), and
 * invalidates the `/api/plan` and `/api/billing/status` SWR caches on
 * success so the UI reflects the new billing state without a full page reload.
 *
 * Actions that redirect to an external URL (checkout, apply-scheduled-change)
 * do NOT clear `pendingAction` — the page will unload before the response
 * returns, so clearing it would cause a brief flash with no practical benefit.
 */
import { useState } from 'react';
import { useSWRConfig } from 'swr';
import type { CheckoutRequestBody, ScheduleChangeRequestBody } from '@/types';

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
 * Attempts to extract a human-readable error message from a non-2xx API
 * response body. Falls back to a caller-supplied default when the body is
 * not valid JSON or does not contain an `error` / `message` field.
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
 * Provides all billing mutation handlers for the billing management page.
 *
 * Returns a `pendingAction` string so the caller can disable the active
 * button and show a spinner without managing individual loading flags per
 * action. Only one action can be pending at a time — a second call while
 * one is already in flight will still work but the indicator will reflect
 * only the newer action.
 */
export function useBillingActions() {
    const { mutate } = useSWRConfig();
    const [pendingAction, setPendingAction] = useState<PendingAction>(null);

    /**
     * Invalidates both the plan and billing-status SWR caches simultaneously.
     * Called after any mutation that changes subscription or channel state so
     * the billing page re-renders with fresh data without a page reload.
     */
    const refreshBillingState = async () => {
        await Promise.all([
            mutate('/api/plan'),
            mutate('/api/billing/status'),
        ]);
    };

    /**
     * Navigates to a checkout URL that was already created in a previous
     * session (e.g. the merchant started checkout but never completed it and
     * is now returning to the billing page). Reuses the existing checkout
     * rather than creating a new one to avoid duplicate pending subscriptions.
     */
    const continueCheckout = (checkoutUrl: string) => {
        setPendingAction('checkout');
        window.location.assign(checkoutUrl);
    };

    /**
     * Creates a new BC Unified Billing checkout session and redirects the
     * merchant to the hosted checkout page. Because the user leaves the app,
     * `pendingAction` is intentionally NOT cleared in the finally block —
     * the page will unload before the promise settles.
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
     * Forces a scheduled downgrade or channel-reduction that has reached its
     * effective date to be applied immediately. The server re-creates a checkout
     * session at the new lower price point, so the merchant is redirected to
     * the BC hosted checkout page to confirm the final amount.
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
     * Schedules a plan change (upgrade or downgrade) to take effect at the end
     * of the current billing period. On success the server writes a
     * `BillingChange` record with `status: 'pending_effective_date'` and
     * returns the effective date so the UI can display a confirmation message.
     * Refreshes billing state so the pending-change banner appears immediately.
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
     * Cancels the active subscription at the BC Unified Billing level.
     * The plan reverts to `free` once the webhook confirms cancellation;
     * the UI reflects the scheduled-cancel state immediately via billing status.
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
     * Cancels a pending scheduled plan change (e.g. a downgrade that has not
     * yet taken effect). The `BillingChange` record is marked `abandoned` and
     * billing state is refreshed so the pending-change banner disappears.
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
     * Marks an abandoned `pending_checkout` BillingChange as `abandoned` so
     * the "You have an incomplete checkout" banner is dismissed. Should only
     * be called when the merchant explicitly decides not to complete the
     * checkout they started.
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
     * Sets the free-plan locked channel, overriding the one captured
     * automatically on the first duplication. Useful when a merchant wants
     * to switch which channel they use before spending any of their 5 free
     * duplications — or when an admin corrects a mis-set channel.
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
     * Persists the paid-plan channel allowlist. The list controls which channels
     * the merchant can duplicate to; channels not in the list are rejected
     * server-side by `assertPlanCoversChannel`. The channel count drives the
     * monthly add-on price, so changes here may also change the next invoice.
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
