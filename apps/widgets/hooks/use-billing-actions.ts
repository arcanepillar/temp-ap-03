import { useState } from 'react';
import { useSWRConfig } from 'swr';
import type { CheckoutRequestBody, ScheduleChangeRequestBody } from '@/types';

type PendingAction =
    | 'apply-scheduled-change'
    | 'cancel'
    | 'cancel-scheduled-change'
    | 'clear-pending-checkout'
    | 'checkout'
    | 'save-channels'
    | 'schedule-change'
    | null;

async function readErrorMessage(response: Response, fallback: string) {
    try {
        const payload = await response.json() as { error?: string; message?: string };
        return payload.error ?? payload.message ?? fallback;
    } catch {
        return fallback;
    }
}

export function useBillingActions() {
    const { mutate } = useSWRConfig();
    const [pendingAction, setPendingAction] = useState<PendingAction>(null);

    const refreshBillingState = async () => {
        await Promise.all([
            mutate('/api/plan'),
            mutate('/api/billing/status'),
        ]);
    };

    const continueCheckout = (checkoutUrl: string) => {
        setPendingAction('checkout');
        window.location.assign(checkoutUrl);
    };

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
