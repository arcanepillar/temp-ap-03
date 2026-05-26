'use client';

import type { ReactNode } from 'react';
import { PlanGate as PlanGateUI, UpgradePrompt } from '@arcane/ui';
import { usePlan } from '@/hooks/use-plan';
import { useBillingActions } from '@/hooks/use-billing-actions';
import { useBillingStatus } from '@/hooks/use-billing-status';
import { useChannels } from '@/hooks/use-channels';
import { normalizeChannelIds } from '@/lib/utils';
import type { PlanTier } from '@/types';

interface Props {
    requiredTier: PlanTier;
    children: ReactNode;
    fallback?: ReactNode;
    message?: string;
}

/**
 * App-level plan gate. Wraps `@arcane/ui`'s presentational `PlanGate` with the
 * widget-creator app's own plan hook. Falls back to `UpgradePrompt` (also from `@arcane/ui`)
 * wired to the app's billing action hooks.
 *
 * Server routes still enforce the same entitlements before performing any privileged
 * action — this gate is for UI affordances only.
 */
export function PlanGate({ requiredTier, children, fallback, message }: Props) {
    const { data: plan } = usePlan();
    const { continueCheckout, pendingAction, startCheckout } = useBillingActions();
    const { data: billing } = useBillingStatus();
    const { data: channelsData } = useChannels();

    const channels = channelsData?.data ?? [];
    const pendingCheckoutUrl = billing?.pendingChange?.status === 'pending_checkout'
        ? billing.pendingChange.checkoutUrl
        : null;
    const hasBlockingPendingChange = Boolean(billing?.pendingChange);

    const currentChannelIds = normalizeChannelIds(
        plan?.activatedChannelIds?.length
            ? plan.activatedChannelIds
            : channels.slice(0, Math.max(1, plan?.channelCount ?? 1)).map((ch) => ch.id),
    );
    const fallbackChannelId = channels[0]?.id ?? plan?.lockedChannelId ?? 1;

    const handleUpgrade = async () => {
        if (pendingCheckoutUrl) {
            continueCheckout(pendingCheckoutUrl);
            return;
        }
        if (hasBlockingPendingChange) {
            window.location.assign('/billing');
            return;
        }
        const tier = requiredTier === 'free' ? 'starter' : requiredTier === 'plus' ? 'pro' : requiredTier;
        await startCheckout({
            channelIds: currentChannelIds.length > 0 ? currentChannelIds : [fallbackChannelId],
            tier,
        });
    };

    return (
        <PlanGateUI
            currentTier={plan?.tier as PlanTier | undefined}
            requiredTier={requiredTier}
            fallback={fallback ?? (
                <UpgradePrompt
                    requiredTier={requiredTier === 'free' ? 'starter' : requiredTier === 'plus' ? 'pro' : requiredTier as 'starter' | 'pro'}
                    message={message}
                    pendingAction={pendingAction}
                    pendingCheckoutUrl={pendingCheckoutUrl}
                    hasBlockingPendingChange={hasBlockingPendingChange}
                    onUpgrade={handleUpgrade}
                />
            )}
        >
            {children}
        </PlanGateUI>
    );
}
