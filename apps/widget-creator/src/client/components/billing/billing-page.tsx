'use client';

import { useState } from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@arcane/ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { PlanSelector } from '@arcane/ui';
import { useBillingActions } from '@/hooks/use-billing-actions';
import { useBillingState } from '@/hooks/use-billing-state';
import { usePlatformContext } from '@/hooks/use-platform-context';
import { widgetCreatorBillingCatalog } from '@/lib/billing/catalog';
import type { PlanTier } from '@/types';
import {
    fmt,
    formatDate,
    STATUS_ICON,
    TIER_LABELS,
    TIER_VARIANTS,
} from './billing-ui-config';

/**
 * Routed billing and plan management page. Renders the merchant's current plan state,
 * a channel usage summary, a pricing breakdown for extra channels, and the plan selector.
 *
 * Key UX constraints:
 * - All plan actions are disabled while a `pendingAction` is in flight (prevents double-submit).
 * - Pending checkouts block the plan selector — the merchant must complete or clear the
 *   existing checkout before starting a new one (BC Unified Billing allows only one active
 *   checkout per subscription).
 * - `classifyBillingChange` is dynamically imported to keep it out of the initial bundle,
 *   since it's only needed when the merchant clicks a plan selector option.
 * - CMS banners (cross-sell, promotions) are fetched from Platform API context and rendered
 *   after the plan controls. A Duplicator cross-sell fallback is shown when no CMS banner
 *   covers the `cross_sell:duplicator` campaign key.
 */
export function BillingPage() {
    const { data: platformContext } = usePlatformContext();
    const billingBanners = (platformContext?.banners ?? []).filter((banner) => (
        banner.placement === 'billing' || banner.placement === 'dashboard'
    ));
    const showDuplicatorCrossSell = Boolean(
        platformContext?.eligibilityKnown
        && platformContext.eligibleCampaignKeys.includes('cross_sell:duplicator'),
    );
    const hasCmsDuplicatorCrossSell = billingBanners.some(
        (banner) => banner.campaignKey === 'cross_sell:duplicator',
    );

    const {
        isLoading, channelsLoading, billing, plan,
        tier, isPaid,
        allChannels, channelCount,
        currentChannelIds,
        pendingCheckoutUrl, hasPendingCheckout, pendingEffectiveDate,
        scheduledChangeNeedsCheckout,
    } = useBillingState();
    const {
        activateFreeChannel,
        applyScheduledChange,
        cancelScheduledChange,
        cancelSubscription,
        clearPendingCheckout,
        continueCheckout,
        pendingAction,
        scheduleChange,
        startCheckout,
    } = useBillingActions();

    const hasScheduledChange = billing?.pendingChange?.status === 'pending_effective_date';
    const hasBlockingPendingChange = hasPendingCheckout;

    // Free-channel prompt: show when free plan, no locked channel yet, and multiple channels exist
    const showFreeChannelPrompt =
        !isLoading &&
        tier === 'free' &&
        (plan?.lockedChannelId === null || plan?.lockedChannelId === undefined) &&
        allChannels.length > 1;

    const [freeChannelSelection, setFreeChannelSelection] = useState<string>('');
    const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);

    /** Locks the free plan to the merchant's selected channel. Shown once per store before any channel is set. */
    const handleSetFreeChannel = async () => {
        const channelId = Number(freeChannelSelection);
        if (!channelId) return;
        try {
            await activateFreeChannel(channelId);
            toast.success('Free plan channel set. This channel is now locked to your free plan.');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to set free channel.');
        }
    };

    const handleCancelSubscriptionConfirmed = async () => {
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

    /**
     * Handles plan selector submissions from `PlanSelector`. Dispatches to the correct
     * billing action based on the classified change kind:
     * - Free tier → cancel subscription with confirmation dialog.
     * - Downgrade or remove_channels → schedule a deferred change effective at period end.
     * - Upgrade or add_channels → immediate checkout via BC Unified Billing.
     */
    const handleSelectPlan = async (targetTier: string, channelIds: number[]) => {
        try {
            if (targetTier === 'free') {
                // Selecting the already-active free tier is a UI reset, not a billing cancellation.
                if (tier === 'free') return;

                setCancelConfirmOpen(true);
                return;
            }

            const { classifyBillingChange } = await import('@/lib/services/billing/billing-logic');
            const currentPlan = {
                activatedChannelIds: plan?.activatedChannelIds ?? [],
                channelCount: plan?.channelCount ?? channelCount,
                subscriptionId: billing?.subscriptionId ?? null,
                tier: tier as PlanTier,
            };
            const change = classifyBillingChange(currentPlan, targetTier as PlanTier, channelIds);

            if (change === 'downgrade' || change === 'remove_channels') {
                const result = await scheduleChange({ channelIds, tier: targetTier as Exclude<PlanTier, 'free'> });
                toast.success(
                    result.effectiveAt
                        ? `Change to ${TIER_LABELS[targetTier] ?? targetTier} scheduled for ${new Date(result.effectiveAt).toLocaleDateString()}.`
                        : `Change to ${TIER_LABELS[targetTier] ?? targetTier} scheduled.`,
                );
            } else {
                await startCheckout({ channelIds, tier: targetTier as Exclude<PlanTier, 'free'> });
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to change plan.');
        }
    };

    /** Voids the pending scheduled plan change so the merchant can choose a different plan without waiting for period end. */
    const handleCancelScheduledChange = async () => {
        try {
            await cancelScheduledChange();
            toast.success('Scheduled change cancelled.');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to cancel scheduled change.');
        }
    };

    /**
     * Clears a stale pending checkout record so the merchant can initiate a fresh one.
     * Needed when a previous checkout URL was abandoned or expired without the merchant
     * completing or explicitly cancelling it.
     */
    const handleClearPendingCheckout = async () => {
        try {
            await clearPendingCheckout();
            toast.success('Pending checkout cleared. You can now start a new checkout.');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to clear pending checkout.');
        }
    };

    const pendingTier =
        pendingAction === 'checkout' || pendingAction === 'schedule-change'
            ? undefined
            : null;

    return (
        <div className="flex min-h-0 flex-1 flex-col bg-background">
            {/* ── Header ── */}
            <header className="flex shrink-0 items-center gap-3 border-b border-border bg-background px-4 py-3">
                <Button variant="ghost" size="sm" onClick={() => window.location.assign('/')}>
                    <ArrowLeft className="size-4" />
                    Back
                </Button>
                <h1 className="text-sm font-semibold tracking-tight">Plan &amp; Billing</h1>
            </header>

            {/* ── Body ── */}
            <div className="min-h-0 flex-1 overflow-y-auto">
                <div className="mx-auto w-full max-w-4xl px-4 py-6">
                    {isLoading ? (
                        <div className="flex flex-col gap-3">
                            {Array.from({ length: 3 }).map((_, index) => (
                                <Skeleton key={index} className="h-20 w-full rounded-lg" />
                            ))}
                        </div>
                    ) : (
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
                                            {pendingAction === 'checkout' && <Loader2 className="animate-spin" />}
                                            Continue checkout
                                        </Button>
                                    )}
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={handleClearPendingCheckout}
                                        disabled={pendingAction !== null}
                                    >
                                        {pendingAction === 'clear-pending-checkout' && <Loader2 className="animate-spin" />}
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
                                    {billing?.pendingChange?.kind === 'downgrade' && billing.pendingChange.targetTier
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
                                            {(pendingAction === 'apply-scheduled-change' || pendingAction === 'checkout') && (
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
                                            {pendingAction === 'cancel-scheduled-change' && <Loader2 className="animate-spin" />}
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
                                        +${(billing.pricing.extraChannels * billing.pricing.addonPricePerChannel).toFixed(2)}/mo
                                    </span>
                                </div>
                                <Separator />
                                <div className="flex items-center justify-between text-sm font-semibold">
                                    <span>Total</span>
                                    <span>${billing.pricing.monthlyTotal.toFixed(2)}/mo</span>
                                </div>
                            </div>
                        )}

                        {/* Free-channel prompt */}
                        {showFreeChannelPrompt && (
                            <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-4">
                                <div>
                                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                        Choose your free channel
                                    </p>
                                    <p className="mt-1 text-sm text-muted-foreground">
                                        Your free plan covers one channel. Choose which channel to use — this cannot be changed without upgrading.
                                    </p>
                                </div>
                                {channelsLoading ? (
                                    <Skeleton className="h-20 w-full" />
                                ) : (
                                    <RadioGroup
                                        value={freeChannelSelection || String(allChannels[0]?.id ?? '')}
                                        onValueChange={setFreeChannelSelection}
                                    >
                                        {allChannels.map((channel) => (
                                            <div key={channel.id} className="flex items-center gap-2">
                                                <RadioGroupItem
                                                    value={String(channel.id)}
                                                    id={`fc-${channel.id}`}
                                                    disabled={pendingAction !== null}
                                                />
                                                <Label htmlFor={`fc-${channel.id}`} className="cursor-pointer text-sm">
                                                    {channel.name}
                                                </Label>
                                            </div>
                                        ))}
                                    </RadioGroup>
                                )}
                                <Button
                                    size="sm"
                                    className="self-start"
                                    onClick={handleSetFreeChannel}
                                    disabled={pendingAction !== null || channelsLoading}
                                >
                                    {pendingAction === 'activate-free-channel' && <Loader2 className="animate-spin" />}
                                    Set free channel
                                </Button>
                            </div>
                        )}

                        {/* Plan selector */}
                        <div>
                            <p className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                                Change plan
                            </p>
                            <PlanSelector
                                catalog={widgetCreatorBillingCatalog}
                                currentTier={tier}
                                channels={allChannels}
                                activeChannelIds={currentChannelIds}
                                onSelectPlan={handleSelectPlan}
                                disabled={hasBlockingPendingChange || pendingAction !== null}
                                isLoading={isLoading || channelsLoading}
                                pendingTier={pendingTier ?? null}
                            />
                        </div>

                        {/* Cancel subscription */}
                        {isPaid && (
                            <Button
                                variant="destructive"
                                className="w-full"
                                onClick={() => handleSelectPlan('free', [])}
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

                        {billing?.subscriptionId && (
                            <p className="text-center text-[11px] text-muted-foreground">
                                Managed by BigCommerce · Subscription {billing.subscriptionId}
                            </p>
                        )}
                        </div>
                    )}

                    {billingBanners.map((banner) => (
                        <div key={banner.id} className="mt-4 rounded-lg border border-border p-4">
                        {banner.campaignKey && (
                            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                                Also from Arcane &amp; Pillar
                            </p>
                        )}
                        <div className="mt-1 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div>
                                <p className="text-sm font-medium">{banner.title}</p>
                                <p className="mt-0.5 text-sm text-muted-foreground">{banner.message}</p>
                            </div>
                            {banner.href && banner.ctaLabel && (
                                <Button asChild size="sm" variant="outline">
                                    <a href={banner.href} rel="noreferrer" target="_blank">
                                        {banner.ctaLabel}
                                    </a>
                                </Button>
                            )}
                        </div>
                        </div>
                    ))}

                    {showDuplicatorCrossSell && !hasCmsDuplicatorCrossSell && (
                        <div className="mt-4 rounded-lg border border-border p-4">
                        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                            Also from Arcane &amp; Pillar
                        </p>
                        <p className="mt-1 text-sm font-medium">Duplicator</p>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Copy pages, layouts, and widgets across channels — duplicate an entire storefront setup in seconds.
                        </p>
                        </div>
                    )}
                </div>
            </div>

            {/* Subscription cancellation confirmation — replaces window.confirm() */}
            <AlertDialog open={cancelConfirmOpen} onOpenChange={setCancelConfirmOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Cancel subscription?</AlertDialogTitle>
                        <AlertDialogDescription>
                            You will return to the free plan. Paid access continues until the end of your current billing period.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Keep plan</AlertDialogCancel>
                        <AlertDialogAction onClick={handleCancelSubscriptionConfirmed}>
                            Yes, cancel
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
