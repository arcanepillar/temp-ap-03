'use client';

/**
 * PlanSelector — interactive plan and channel selection UI for the billing upgrade flow.
 *
 * Renders the catalog's visible paid plans as selectable cards with per-plan pricing,
 * feature bullets, and a channel multi-select (when the plan supports add-on channels).
 * Computes a live `BillingQuote` via `@arcane/billing` on every plan/channel change
 * and calls `onSelectPlan` when the merchant confirms their selection.
 *
 * The current plan is highlighted and its "Upgrade" button is replaced with a
 * "Current plan" indicator. Loading state shows skeletons while the channel list
 * or current subscription is being fetched.
 */
import * as React from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import {
    centsToDollars,
    getVisiblePlans,
    normalizeChannelIds,
    quoteBillingPlan,
    type BillingCatalog,
} from '@arcane/billing';
import { Badge } from '../badge';
import { Button } from '../button';
import { Checkbox } from '../checkbox';
import { Label } from '../label';
import { Separator } from '../separator';
import { Skeleton } from '../skeleton';
import { cn } from '../utils';

export type BillingChannel = {
    id: number;
    name: string;
};

export type PlanSelectorProps = {
    catalog: BillingCatalog<string, object>;
    currentTier: string;
    channels: BillingChannel[];
    activeChannelIds: number[];
    onSelectPlan: (tier: string, channelIds: number[]) => void;
    disabled?: boolean;
    isLoading?: boolean;
    pendingTier?: string | null;
};

function defaultChannelIds(activeChannelIds: number[], channels: BillingChannel[]): Set<number> {
    if (activeChannelIds.length > 0) return new Set(activeChannelIds);
    if (channels.length > 0) return new Set([channels[0]!.id]);
    return new Set();
}

function formatCents(cents: number): string {
    const dollars = centsToDollars(cents);
    return dollars % 1 === 0 ? `$${dollars.toFixed(0)}` : `$${dollars.toFixed(2)}`;
}

export function PlanSelector({
    catalog,
    currentTier,
    channels,
    activeChannelIds,
    onSelectPlan,
    disabled = false,
    isLoading = false,
    pendingTier = null,
}: PlanSelectorProps): React.ReactElement | null {
    const plans = getVisiblePlans(catalog);
    const [selectedTier, setSelectedTier] = React.useState<string | null>(null);
    const [selectedChannelIds, setSelectedChannelIds] = React.useState<Set<number>>(
        new Set(activeChannelIds),
    );

    /**
     * Selects a plan card without starting billing work for the already-active free tier.
     * The free plan has no checkout, so when it is already current it only clears an
     * open paid-plan preview instead of calling the app's cancellation handler.
     */
    const handleSelectCard = (planKey: string, isFree: boolean) => {
        if (disabled) return;
        if (isFree) {
            if (planKey === currentTier) {
                setSelectedTier(null);
                setSelectedChannelIds(defaultChannelIds(activeChannelIds, channels));
                return;
            }
            onSelectPlan(planKey, []);
            return;
        }
        if (selectedTier === planKey) {
            setSelectedTier(null);
            return;
        }
        setSelectedTier(planKey);
        setSelectedChannelIds(defaultChannelIds(activeChannelIds, channels));
    };

    const toggleChannel = (id: number) => {
        setSelectedChannelIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) {
                next.delete(id);
            } else {
                next.add(id);
            }
            return next;
        });
    };

    // Compute live quote for the channel panel
    let quote: ReturnType<typeof quoteBillingPlan> | null = null;
    if (selectedTier && selectedChannelIds.size > 0) {
        try {
            quote = quoteBillingPlan(catalog, {
                planKey: selectedTier,
                channelIds: Array.from(selectedChannelIds),
            });
        } catch {
            quote = null;
        }
    }

    // Slot-swap: same tier, same count, different channel set
    const normalizedSelected = normalizeChannelIds(Array.from(selectedChannelIds));
    const normalizedActive = normalizeChannelIds(activeChannelIds);
    const isSlotSwap =
        selectedTier === currentTier &&
        normalizedSelected.length === normalizedActive.length &&
        !normalizedSelected.every((id, i) => id === normalizedActive[i]);

    const confirmDisabled =
        disabled ||
        selectedChannelIds.size === 0 ||
        isSlotSwap ||
        pendingTier === selectedTier;

    if (isLoading) {
        return (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                    <Skeleton key={i} className="h-48 w-full rounded-lg" />
                ))}
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-4">
            {/* Plan grid */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {plans.map((plan) => {
                    const isCurrent = plan.key === currentTier;
                    const isSelected = plan.key === selectedTier;
                    const monthlyPrice = plan.isFree
                        ? null
                        : plan.prices[catalog.defaultInterval];
                    const isPending = pendingTier === plan.key;

                    return (
                        <div
                            key={plan.key}
                            className={cn(
                                'relative flex flex-col gap-3 rounded-lg border p-4 transition-colors',
                                isSelected
                                    ? 'border-primary bg-primary/5'
                                    : 'border-border bg-background',
                                !disabled && 'cursor-pointer hover:border-primary/50',
                                disabled && 'opacity-60 cursor-not-allowed',
                            )}
                            onClick={() => handleSelectCard(plan.key, Boolean(plan.isFree))}
                        >
                            {isCurrent && (
                                <Badge
                                    variant="secondary"
                                    className="absolute right-3 top-3 text-[10px]"
                                >
                                    Current
                                </Badge>
                            )}

                            <div>
                                <p className="text-sm font-semibold">{plan.label}</p>
                                <p className="mt-0.5 text-lg font-bold">
                                    {monthlyPrice
                                        ? `${formatCents(monthlyPrice.amountCents)}/mo`
                                        : 'Free'}
                                </p>
                                {!plan.isFree && plan.channelPolicy.addonPriceCents?.[catalog.defaultInterval] && (
                                    <p className="text-[11px] text-muted-foreground">
                                        +{formatCents(plan.channelPolicy.addonPriceCents[catalog.defaultInterval]!)}/mo per extra channel
                                    </p>
                                )}
                            </div>

                            <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
                                {plan.featureBullets.map((bullet) => (
                                    <li key={bullet} className="flex items-start gap-1.5">
                                        <CheckCircle2 className="mt-0.5 size-3 shrink-0 text-green-500" />
                                        {bullet}
                                    </li>
                                ))}
                            </ul>

                            {plan.isFree ? (
                                <Button
                                    size="sm"
                                    variant={isCurrent ? 'outline' : 'ghost'}
                                    className="mt-auto w-full"
                                    disabled={disabled || isCurrent}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        if (!isCurrent) onSelectPlan(plan.key, []);
                                    }}
                                >
                                    {isCurrent ? 'Current plan' : 'Downgrade to Free'}
                                </Button>
                            ) : (
                                <Button
                                    size="sm"
                                    variant={isSelected ? 'default' : isCurrent ? 'outline' : 'secondary'}
                                    className="mt-auto w-full"
                                    disabled={disabled}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        handleSelectCard(plan.key, false);
                                    }}
                                >
                                    {isPending && <Loader2 className="animate-spin" />}
                                    {isCurrent && !isSelected ? 'Current plan' : isSelected ? 'Cancel' : 'Select'}
                                </Button>
                            )}
                        </div>
                    );
                })}
            </div>

            {/* Channel panel — shown when a paid plan is selected */}
            {selectedTier && (
                <div className="rounded-lg border border-primary/30 bg-muted/30 p-4">
                    <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Choose channels for{' '}
                        {plans.find((p) => p.key === selectedTier)?.label ?? selectedTier}
                    </p>

                    {channels.length === 0 ? (
                        <p className="mt-2 text-xs text-muted-foreground">
                            No eligible channels found for this store.
                        </p>
                    ) : (
                        <div className="mt-3 flex flex-col gap-2">
                            {channels.map((channel, index) => {
                                const checked = selectedChannelIds.has(channel.id);
                                return (
                                    <div key={channel.id} className="flex items-center gap-2">
                                        <Checkbox
                                            id={`ps-ch-${channel.id}`}
                                            checked={checked}
                                            onCheckedChange={() => toggleChannel(channel.id)}
                                            disabled={disabled}
                                        />
                                        <Label
                                            htmlFor={`ps-ch-${channel.id}`}
                                            className="cursor-pointer text-sm"
                                        >
                                            {channel.name}
                                            {index === 0 && (
                                                <span className="ml-1.5 text-xs text-muted-foreground">
                                                    (included)
                                                </span>
                                            )}
                                        </Label>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {/* Slot-swap warning */}
                    {isSlotSwap && (
                        <p className="mt-3 text-xs text-muted-foreground">
                            Your plan covers {normalizedActive.length} channel slot
                            {normalizedActive.length !== 1 ? 's' : ''}. To switch to a different
                            channel, add it via checkout first, then remove the old one at period
                            end.
                        </p>
                    )}

                    {/* Pricing preview */}
                    {quote && !isSlotSwap && (
                        <div className="mt-3">
                            <Separator className="mb-3" />
                            <div className="flex items-center justify-between text-sm">
                                <span className="text-muted-foreground">
                                    {plans.find((p) => p.key === selectedTier)?.label} base
                                </span>
                                <span>{formatCents(quote.basePriceCents)}/mo</span>
                            </div>
                            {quote.extraChannelCount > 0 && (
                                <div className="flex items-center justify-between text-sm text-muted-foreground">
                                    <span>
                                        {quote.extraChannelCount} extra channel
                                        {quote.extraChannelCount !== 1 ? 's' : ''} ×{' '}
                                        {formatCents(quote.addonPricePerChannelCents)}/mo
                                    </span>
                                    <span>
                                        +{formatCents(quote.extraChannelCount * quote.addonPricePerChannelCents)}/mo
                                    </span>
                                </div>
                            )}
                            <Separator className="my-2" />
                            <div className="flex items-center justify-between text-sm font-semibold">
                                <span>Monthly total</span>
                                <span>{formatCents(quote.totalCents)}/mo</span>
                            </div>
                        </div>
                    )}

                    <Button
                        className="mt-4 w-full"
                        disabled={confirmDisabled}
                        onClick={() => {
                            if (!selectedTier) return;
                            onSelectPlan(selectedTier, normalizeChannelIds(Array.from(selectedChannelIds)));
                            setSelectedTier(null);
                        }}
                    >
                        {pendingTier === selectedTier && <Loader2 className="animate-spin" />}
                        Confirm
                    </Button>
                </div>
            )}
        </div>
    );
}
