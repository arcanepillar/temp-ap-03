'use client';

import { useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { useBillingActions } from '@/hooks/use-billing-actions';
import { useBillingState } from '@/hooks/use-billing-state';
import type { PlanTier } from '@/types';
import {
    fmt,
    formatDate,
    formatPrice,
    PAID_TIERS,
    PLAN_FEATURES,
    STATUS_ICON,
    TIER_LABELS,
    TIER_RANK,
    TIER_VARIANTS,
} from './billing-ui-config';

/**
 * Routed billing and plan management UI. Client-only for the same reasons as the
 * main embedded app shell: SWR, session cookie state, and redirect handling.
 */
export function BillingPage() {
    const {
        isLoading, channelsLoading, billing, plan,
        tier, isPaid, paidTier,
        allChannels, channelCount,
        selectedChannels, toggleChannel,
        proposedChannelIds, proposedChannelCount,
        hasChannelSelection, hasChannelChange, isChannelAddition, isChannelReduction,
        proposedTotal, pendingCheckoutUrl, hasPendingCheckout, pendingEffectiveDate,
        scheduledChangeNeedsCheckout, upgradeTarget, resolveCheckoutChannelIds,
    } = useBillingState();
    const {
        applyScheduledChange,
        cancelScheduledChange,
        cancelSubscription,
        clearPendingCheckout,
        continueCheckout,
        pendingAction,
        scheduleChange,
        startCheckout,
    } = useBillingActions();

    // Swapping which channels fill a slot (same count, different IDs) is not permitted —
    // it would let merchants rotate between channels without paying for additional slots.
    const isSlotSwap = hasChannelChange && !isChannelAddition && !isChannelReduction;
    const hasScheduledChange = billing?.pendingChange?.status === 'pending_effective_date';
    // Only a pending_checkout hard-blocks all actions. A pending_effective_date (scheduled
    // downgrade) can be cancelled or replaced, so upgrade/channel actions remain available.
    const hasBlockingPendingChange = hasPendingCheckout;
    // All tiers below the current one are valid downgrade targets, highest-to-lowest
    // so the list reads naturally (pro before starter).
    const downgradeTargets = PAID_TIERS.filter(
        (t) => (TIER_RANK[t] ?? 0) < (TIER_RANK[tier] ?? 0),
    ).reverse();

    const [downgradeTarget, setDowngradeTarget] = useState<Exclude<PlanTier, 'free'> | ''>('');

    const handleChannelAction = async () => {
        if (!paidTier || !hasChannelChange) return;
        try {
            if (!hasChannelSelection) {
                throw new Error('Keep at least one channel selected or cancel the subscription.');
            }
            if (isChannelAddition) {
                await startCheckout({ channelIds: proposedChannelIds, tier: paidTier });
                return;
            }
            if (isChannelReduction) {
                const result = await scheduleChange({ channelIds: proposedChannelIds, tier: paidTier });
                toast.success(
                    result.effectiveAt
                        ? `Channel reduction scheduled for ${new Date(result.effectiveAt).toLocaleDateString()}.`
                        : 'Channel reduction scheduled.',
                );
                return;
            }
            // isSlotSwap: same count but different channels — not permitted.
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to update channel coverage.');
        }
    };

    const handleTierUpgrade = async (targetTier: Exclude<PlanTier, 'free'>) => {
        try {
            await startCheckout({ channelIds: resolveCheckoutChannelIds(), tier: targetTier });
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to start checkout.');
        }
    };

    const handleTierDowngrade = async () => {
        if (!downgradeTarget) return;
        try {
            const result = await scheduleChange({ channelIds: resolveCheckoutChannelIds(), tier: downgradeTarget });
            toast.success(
                result.effectiveAt
                    ? `Downgrade to ${TIER_LABELS[downgradeTarget]} scheduled for ${new Date(result.effectiveAt).toLocaleDateString()}.`
                    : `Downgrade to ${TIER_LABELS[downgradeTarget]} scheduled.`,
            );
            setDowngradeTarget('');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to schedule downgrade.');
        }
    };

    const handleCancelScheduledChange = async () => {
        try {
            await cancelScheduledChange();
            toast.success('Scheduled change cancelled.');
            setDowngradeTarget('');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to cancel scheduled change.');
        }
    };

    const handleCancel = async () => {
        try {
            const result = await cancelSubscription();
            toast.success(
                result.cancelledAt
                    ? `Cancellation scheduled for ${new Date(result.cancelledAt).toLocaleDateString()}.`
                    : 'Subscription cancelled.',
            );
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to cancel subscription.');
        }
    };

    const handleClearPendingCheckout = async () => {
        try {
            await clearPendingCheckout();
            toast.success('Pending checkout cleared. You can now start a new checkout.');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to clear pending checkout.');
        }
    };

    return (
        <div className="flex min-h-dvh flex-col bg-background">
            {/* ── Header ── */}
            <header className="flex shrink-0 items-center gap-3 border-b border-border bg-background px-4 py-3">
                <Button variant="ghost" size="sm" onClick={() => window.location.assign('/')}>
                    <ArrowLeft className="size-4" />
                    Back
                </Button>
                <h1 className="text-sm font-semibold tracking-tight">Plan &amp; Billing</h1>
            </header>

            {/* ── Body ── */}
            <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">
                {isLoading ? (
                    <div className="flex flex-col gap-3">
                        {Array.from({ length: 5 }).map((_, index) => (
                            <Skeleton key={index} className="h-20 w-full rounded-lg" />
                        ))}
                    </div>
                ) : (
                    <div className="grid gap-4 md:grid-cols-2">
                        {/* ── Left column ── */}
                        <div className="flex flex-col gap-4">
                            {/* Pending checkout banner */}
                            {hasPendingCheckout && (
                                <div className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/30">
                                    <div>
                                        <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                                            Checkout pending
                                        </p>
                                        <p className="mt-1 text-sm text-amber-800 dark:text-amber-300">
                                            {pendingCheckoutUrl
                                                ? 'A checkout is in progress. Finish it or clear it to start a new one. Other plan actions are paused until this is resolved.'
                                                : 'The previous checkout did not finish cleanly. Clear it to retry.'}
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {pendingCheckoutUrl && (
                                            <Button
                                                size="sm"
                                                onClick={() => continueCheckout(pendingCheckoutUrl)}
                                                disabled={pendingAction !== null}
                                            >
                                                {pendingAction === 'checkout' && (
                                                    <Loader2 className="animate-spin" />
                                                )}
                                                Continue checkout
                                            </Button>
                                        )}
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={handleClearPendingCheckout}
                                            disabled={pendingAction !== null}
                                        >
                                            {pendingAction === 'clear-pending-checkout' && (
                                                <Loader2 className="animate-spin" />
                                            )}
                                            Clear &amp; start over
                                        </Button>
                                    </div>
                                </div>
                            )}

                            {/* Scheduled change */}
                            {pendingEffectiveDate && (
                                <div className="flex flex-col gap-3 rounded-lg border border-border p-4">
                                    <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                                        Scheduled change
                                    </p>
                                    <p className="text-sm">
                                        {billing?.pendingChange?.kind === 'downgrade' &&
                                        billing.pendingChange.targetTier
                                            ? `Downgrade to ${TIER_LABELS[billing.pendingChange.targetTier] ?? billing.pendingChange.targetTier} on ${formatDate(pendingEffectiveDate)}.`
                                            : billing?.pendingChange?.kind === 'remove_channels'
                                              ? `Reduced channel coverage takes effect on ${formatDate(pendingEffectiveDate)}.`
                                              : `Subscription changes take effect on ${formatDate(pendingEffectiveDate)}.`}
                                    </p>
                                    <div className="flex flex-wrap gap-2">
                                        {scheduledChangeNeedsCheckout && (
                                            <Button
                                                size="sm"
                                                onClick={applyScheduledChange}
                                                disabled={pendingAction !== null}
                                            >
                                                {(pendingAction === 'apply-scheduled-change' ||
                                                    pendingAction === 'checkout') && (
                                                    <Loader2 className="animate-spin" />
                                                )}
                                                Continue scheduled change
                                            </Button>
                                        )}
                                        {hasScheduledChange && (
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                onClick={handleCancelScheduledChange}
                                                disabled={pendingAction !== null}
                                            >
                                                {pendingAction === 'cancel-scheduled-change' && (
                                                    <Loader2 className="animate-spin" />
                                                )}
                                                Cancel scheduled change
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* Current plan summary */}
                            <div className="flex items-center justify-between rounded-lg border border-border p-4">
                                <div>
                                    <p className="text-xs text-muted-foreground">Current plan</p>
                                    <div className="mt-1 flex items-center gap-2">
                                        <Badge variant={TIER_VARIANTS[tier] ?? 'outline'}>
                                            {TIER_LABELS[tier] ?? tier}
                                        </Badge>
                                        {billing && (
                                            <span className="flex items-center gap-1 text-xs text-muted-foreground">
                                                {STATUS_ICON[billing.billingStatus] ?? null}
                                                {billing.billingStatus}
                                            </span>
                                        )}
                                    </div>
                                </div>
                                <p className="text-lg font-semibold">{fmt(billing?.pricing?.basePrice ?? 0)}</p>
                            </div>

                            {/* Usage */}
                            {plan && (
                                <div className="flex flex-col gap-2 rounded-lg border border-border p-4">
                                    <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                                        Usage
                                    </p>
                                    <div className="flex items-center justify-between text-sm">
                                        <span>Duplications</span>
                                        <span className="font-mono">
                                            {plan.tier === 'free'
                                                ? `${plan.duplicateCount} / 5`
                                                : `${plan.duplicateCount} (unlimited)`}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between text-sm">
                                        <span>Channels</span>
                                        <span className="font-mono">{channelCount}</span>
                                    </div>
                                    {billing?.currentPeriodEnd && (
                                        <div className="flex items-center justify-between text-sm">
                                            <span>Current period ends</span>
                                            <span className="font-mono text-muted-foreground">
                                                {formatDate(billing.currentPeriodEnd)}
                                            </span>
                                        </div>
                                    )}
                                    {billing?.trialEndsAt && (
                                        <div className="flex items-center justify-between text-sm">
                                            <span>Trial ends</span>
                                            <span className="font-mono text-yellow-600">
                                                {new Date(billing.trialEndsAt).toLocaleDateString()}
                                            </span>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Monthly breakdown */}
                            {isPaid && billing?.pricing && billing.pricing.extraChannels > 0 && (
                                <div className="flex flex-col gap-2 rounded-lg border border-border p-4">
                                    <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                                        Monthly breakdown
                                    </p>
                                    <div className="flex items-center justify-between text-sm">
                                        <span>{TIER_LABELS[tier]} base</span>
                                        <span>${billing.pricing.basePrice}/mo</span>
                                    </div>
                                    <div className="flex items-center justify-between text-sm text-muted-foreground">
                                        <span>
                                            {billing.pricing.extraChannels} extra channel
                                            {billing.pricing.extraChannels !== 1 ? 's' : ''} ×
                                            ${billing.pricing.addonPricePerChannel}/mo
                                        </span>
                                        <span>
                                            +$
                                            {(
                                                billing.pricing.extraChannels *
                                                billing.pricing.addonPricePerChannel
                                            ).toFixed(2)}
                                            /mo
                                        </span>
                                    </div>
                                    <Separator />
                                    <div className="flex items-center justify-between text-sm font-semibold">
                                        <span>Total</span>
                                        <span>${billing.pricing.monthlyTotal.toFixed(2)}/mo</span>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* ── Right column ── */}
                        <div className="flex flex-col gap-4">
                            {/* Plan features */}
                            <div className="flex flex-col gap-2 rounded-lg border border-border p-4">
                                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                                    Included in {TIER_LABELS[tier] ?? tier}
                                </p>
                                <ul className="flex flex-col gap-1.5">
                                    {(PLAN_FEATURES[tier] ?? PLAN_FEATURES.free).map((feature) => (
                                        <li key={feature} className="flex items-center gap-2 text-sm">
                                            <CheckCircle2 className="size-3.5 shrink-0 text-green-500" />
                                            {feature}
                                        </li>
                                    ))}
                                </ul>
                            </div>

                            {/* Channel management (paid plans only) */}
                            {isPaid && (
                                <div className="flex flex-col gap-3 rounded-lg border border-border p-4">
                                    <div className="flex items-center justify-between">
                                        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                                            Active channels
                                        </p>
                                        <span className="text-xs text-muted-foreground">
                                            {proposedChannelCount} selected
                                        </span>
                                    </div>

                                    {channelsLoading ? (
                                        <div className="flex flex-col gap-2">
                                            <Skeleton className="h-5 w-full" />
                                            <Skeleton className="h-5 w-3/4" />
                                        </div>
                                    ) : allChannels.length <= 1 ? (
                                        <p className="text-xs text-muted-foreground">
                                            Your store only has one channel. Add more channels in BigCommerce to
                                            manage them here.
                                        </p>
                                    ) : (
                                        <>
                                            <p className="text-xs text-muted-foreground">
                                                Select the channels this subscription should cover. Adding channels
                                                above {channelCount} starts checkout immediately. Removing channels
                                                below {channelCount} schedules the lower count for the next billing
                                                cycle.
                                            </p>

                                            <div className="flex flex-col gap-2 pt-1">
                                                {allChannels.map((channel) => {
                                                    const checked = selectedChannels.has(channel.id);
                                                    return (
                                                        <div key={channel.id} className="flex items-center gap-2">
                                                            <Checkbox
                                                                id={`bp-ch-${channel.id}`}
                                                                checked={checked}
                                                                onCheckedChange={() => toggleChannel(channel.id)}
                                                                disabled={
                                                                    pendingAction !== null || hasBlockingPendingChange
                                                                }
                                                            />
                                                            <Label
                                                                htmlFor={`bp-ch-${channel.id}`}
                                                                className="cursor-pointer text-sm"
                                                            >
                                                                {channel.name}
                                                            </Label>
                                                        </div>
                                                    );
                                                })}
                                            </div>

                                            {hasChannelChange && hasChannelSelection && !isSlotSwap && (
                                                <div className="rounded-lg border border-border p-3 text-sm">
                                                    <div className="flex items-center justify-between">
                                                        <span>Proposed monthly total</span>
                                                        <span className="font-semibold">
                                                            ${formatPrice(proposedTotal)}/mo
                                                        </span>
                                                    </div>
                                                    <p className="mt-1 text-xs text-muted-foreground">
                                                        {isChannelAddition
                                                            ? `Checkout updates your subscription to ${proposedChannelCount} channels immediately.`
                                                            : `The lower channel count takes effect when the current billing period ends.`}
                                                    </p>
                                                </div>
                                            )}

                                            {isSlotSwap ? (
                                                <p className="text-xs text-muted-foreground">
                                                    Your plan covers {channelCount} channel slot{channelCount !== 1 ? 's' : ''}. To use a different channel, add it via checkout and then remove the old one at period end — this prevents unpaid access to multiple channels.
                                                </p>
                                            ) : (
                                                <Button
                                                    size="sm"
                                                    variant={isChannelAddition ? 'default' : 'outline'}
                                                    className="mt-1"
                                                    onClick={handleChannelAction}
                                                    disabled={
                                                        !hasChannelChange ||
                                                        !hasChannelSelection ||
                                                        pendingAction !== null ||
                                                        hasBlockingPendingChange
                                                    }
                                                >
                                                    {pendingAction !== null && <Loader2 className="animate-spin" />}
                                                    {isChannelAddition
                                                        ? `Add ${proposedChannelCount - channelCount} channel${proposedChannelCount - channelCount === 1 ? '' : 's'} now`
                                                        : 'Schedule lower channel count'}
                                                </Button>
                                            )}
                                        </>
                                    )}
                                </div>
                            )}

                            {/* Plan change actions */}
                            <div className="flex flex-col gap-2">
                                {upgradeTarget && (
                                    <Button
                                        className="w-full"
                                        onClick={() =>
                                            handleTierUpgrade(upgradeTarget as Exclude<PlanTier, 'free'>)
                                        }
                                        disabled={pendingAction !== null || hasBlockingPendingChange}
                                    >
                                        {pendingAction === 'checkout' && <Loader2 className="animate-spin" />}
                                        <Zap className="size-4" />
                                        {tier === 'free'
                                            ? 'Upgrade to Starter'
                                            : `Upgrade to ${TIER_LABELS[upgradeTarget]}`}
                                    </Button>
                                )}

                                {/* Downgrade: select any lower tier, then confirm */}
                                {downgradeTargets.length > 0 && (
                                    <div className="flex gap-2">
                                        <Select
                                            value={downgradeTarget}
                                            onValueChange={(v) =>
                                                setDowngradeTarget(v as Exclude<PlanTier, 'free'>)
                                            }
                                            disabled={pendingAction !== null || hasBlockingPendingChange}
                                        >
                                            <SelectTrigger className="flex-1">
                                                <SelectValue placeholder="Downgrade to…" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {downgradeTargets.map((t) => (
                                                    <SelectItem key={t} value={t}>
                                                        {TIER_LABELS[t]}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                        <Button
                                            variant="outline"
                                            onClick={handleTierDowngrade}
                                            disabled={
                                                !downgradeTarget ||
                                                pendingAction !== null ||
                                                hasBlockingPendingChange
                                            }
                                        >
                                            {pendingAction === 'schedule-change' && (
                                                <Loader2 className="animate-spin" />
                                            )}
                                            Schedule
                                        </Button>
                                    </div>
                                )}

                                {isPaid && (
                                    <Button
                                        variant="destructive"
                                        className="w-full"
                                        onClick={handleCancel}
                                        disabled={
                                            pendingAction !== null ||
                                            hasBlockingPendingChange ||
                                            hasScheduledChange
                                        }
                                    >
                                        {pendingAction === 'cancel' && <Loader2 className="animate-spin" />}
                                        Cancel subscription
                                    </Button>
                                )}
                            </div>

                            {billing?.subscriptionId && (
                                <p className="text-center text-[11px] text-muted-foreground">
                                    Managed by BigCommerce · Subscription {billing.subscriptionId}
                                </p>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
