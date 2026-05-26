'use client';

import { Loader2, Zap } from 'lucide-react';
import { Button } from './button';

export type UpgradeTier = 'starter' | 'pro';

const TIER_LABELS: Record<UpgradeTier, string> = { starter: 'Starter', pro: 'Pro' };
const TIER_PRICES: Record<UpgradeTier, string> = { starter: '$19/mo', pro: '$49/mo' };

interface Props {
    requiredTier: UpgradeTier;
    message?: string;
    /** Whether a checkout or billing action is currently in flight. */
    pendingAction: string | null;
    /** Non-null when a checkout was started but not completed — shows "Continue checkout". */
    pendingCheckoutUrl: string | null;
    /** True when a billing change is already pending — blocks starting a new checkout. */
    hasBlockingPendingChange: boolean;
    /** Called when the merchant clicks the upgrade/continue/open-billing button. */
    onUpgrade: () => void;
}

/**
 * Inline upgrade affordance rendered when a feature is visible but locked by plan tier.
 * Purely presentational — all billing state and actions are passed as props by the
 * caller, which owns the relevant hooks (useBillingActions, useBillingStatus, etc.).
 */
export function UpgradePrompt({
    requiredTier,
    message,
    pendingAction,
    pendingCheckoutUrl,
    hasBlockingPendingChange,
    onUpgrade,
}: Props) {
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
            <Button size="sm" onClick={onUpgrade} disabled={pendingAction !== null}>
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
