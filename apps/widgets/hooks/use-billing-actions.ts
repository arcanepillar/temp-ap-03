/**
 * @file Imperative billing actions hook.
 *
 * All server communication happens through the /api/billing/** routes, which are
 * session-authenticated via cookie — no auth headers required from the client.
 * After any action that mutates plan or billing state, both SWR keys are revalidated
 * together so the UI stays consistent.
 */
import { useState } from 'react';
import { useSWRConfig } from 'swr';
import type { CheckoutRequestBody, ScheduleChangeRequestBody } from '@/types';

/**
 * Identifies which billing action is currently in-flight.
 * null = no action in progress.
 * Used to disable competing buttons while a request is pending and show spinners.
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
 * Attempts to parse a JSON error body from a failed Response and returns the
 * error/message field. Falls back to `fallback` if parsing fails or the fields
 * are absent — prevents the UI from showing a generic fetch error.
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
 * Provides all imperative billing actions available from the billing page.
 *
 * Tracks a single `pendingAction` at a time to gate competing buttons.
 * Each action updates `pendingAction` on entry and clears it in a `finally` block
 * so the flag always resets even when the request throws.
 */
export function useBillingActions() {
    const { mutate } = useSWRConfig();
    const [pendingAction, setPendingAction] = useState<PendingAction>(null);

    /** Revalidates both the plan and billing-status SWR keys after any mutation. */
    const refreshBillingState = async () => {
        await Promise.all([
            mutate('/api/plan'),
            mutate('/api/billing/status'),
        ]);
    };

    /**
     * Redirects to an already-created checkout URL. Used to resume a pending checkout
     * that was interrupted (e.g. browser closed) without creating a new one.
     */
    const continueCheckout = (checkoutUrl: string) => {
        setPendingAction('checkout');
        window.location.assign(checkoutUrl);
    };

    /**
     * Initiates a new BC Unified Billing checkout for an upgrade or new subscription.
     * The server creates a BillingChange record, calls the BC checkout API, and
     * returns a URL the merchant must visit to complete payment. On success the
     * browser is redirected to BigCommerce; the return lands on /api/billing/return.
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
     * Applies a scheduled downgrade or channel reduction that has passed its effective date.
     * The server creates a new BC checkout for the reduced plan and returns a URL
     * that the merchant must visit to confirm the lower billing amount.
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
     * Schedules a downgrade or channel removal to take effect at the end of the current
     * billing period. BC returns the effective date; the BillingChange is stored locally
     * with status `pending_effective_date`. Refreshes billing state so the UI shows
     * the upcoming change immediately.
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
     * Cancels the active subscription via BC Unified Billing. The server determines
     * whether cancellation is immediate or at period end and updates the plan status
     * accordingly. Returns the `cancelledAt` date for display in a toast.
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

    /** Cancels a pending-effective-date billing change before it takes effect. */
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
