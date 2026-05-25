'use client';

import { Loader2, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useBillingActions } from '@/hooks/use-billing-actions';
import { useBillingStatus } from '@/hooks/use-billing-status';
import { useChannels } from '@/hooks/use-channels';
import { usePlan } from '@/hooks/use-plan';
import { normalizeChannelIds } from '@/lib/utils';

interface Props {
    requiredTier: 'starter' | 'pro';
    message?: string;
}

const TIER_LABELS = { starter: 'Starter', pro: 'Pro' };
const TIER_PRICES = { starter: '$19/mo', pro: '$49/mo' };

/**
 * Inline upgrade affordance used when a feature is visible but locked by plan.
 */
export function UpgradePrompt({ requiredTier, message }: Props) {
    const { continueCheckout, pendingAction, startCheckout } = useBillingActions();
    const { data: billing } = useBillingStatus();
    const { data: channelsData } = useChannels();
    const { data: plan } = usePlan();
    const channels = channelsData?.data ?? [];
    const pendingCheckoutUrl = billing?.pendingChange?.status === 'pending_checkout'
        ? billing.pendingChange.checkoutUrl
        : null;
    const hasBlockingPendingChange = Boolean(billing?.pendingChange);

    const currentChannelIds = normalizeChannelIds(
        plan?.activatedChannelIds?.length
            ? plan.activatedChannelIds
            : channels.slice(0, Math.max(1, plan?.channelCount ?? 1)).map((channel) => channel.id),
    );
    const fallbackChannelId = channels[0]?.id ?? plan?.lockedChannelId ?? 1;

    const handleUpgrade = async () => {
        if (pendingCheckoutUrl) {
            continueCheckout(pendingCheckoutUrl);
            return;
        }

        if (hasBlockingPendingChange) {
            // Send the user to the billing page to resolve the blocking change before upgrading.
            window.location.assign('/billing');
            return;
        }

        await startCheckout({
            channelIds: currentChannelIds.length > 0 ? currentChannelIds : [fallbackChannelId],
            tier: requiredTier,
        });
    };

    return (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border p-6 text-center">
            <div className="flex size-10 items-center justify-center rounded-full bg-primary/10">
                <Zap className="size-5 text-primary" />
            </div>
            <div>
                <p className="text-sm font-medium">
                    {message ?? `Requires ${TIER_LABELS[requiredTier]} plan`}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                    {pendingCheckoutUrl
                        ? 'Finish the existing billing checkout to unlock this feature.'
                        : hasBlockingPendingChange
                            ? 'A billing change is already in progress. Open Billing to resolve it.'
                            : `Upgrade to ${TIER_LABELS[requiredTier]} (${TIER_PRICES[requiredTier]}) to unlock this feature.`}
                </p>
            </div>
            <Button size="sm" onClick={handleUpgrade} disabled={pendingAction !== null}>
                {pendingAction === 'checkout' && <Loader2 className="animate-spin" />}
                {pendingCheckoutUrl
                    ? 'Continue checkout'
                    : hasBlockingPendingChange
                        ? 'Open Billing'
                        : `Upgrade to ${TIER_LABELS[requiredTier]}`}
            </Button>
        </div>
    );
}
