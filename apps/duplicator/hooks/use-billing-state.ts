/**
 * @module use-billing-state
 * Consolidated billing page state derived from three SWR data sources:
 * `useBillingStatus` (full billing/subscription details), `usePlan` (quota /
 * channel metadata), and `useChannels` (all available channels from BC).
 *
 * Combines these into a single surface so neither the billing page nor any
 * future compact billing surfaces need to independently combine these hooks.
 * Handles selection reset logic (via the getDerivedState pattern) so the
 * channel checkbox list always reflects the latest saved state when the
 * consuming component opens or the plan changes.
 */
import { useMemo, useState } from 'react';
import { useBillingStatus } from './use-billing-status';
import { useChannels } from './use-channels';
import { usePlan } from './use-plan';
import { normalizeChannelIds } from '@/lib/utils';
import type { PlanTier } from '@/types';

/**
 * Compares two sorted channel ID arrays for equality without allocating.
 * Used during render to decide whether the proposed selection differs from
 * the currently saved allowlist.
 */
const sameIds = (left: number[], right: number[]) =>
    left.length === right.length && left.every((value, index) => value === right[index]);

interface Options {
    /**
     * When provided, selectedChannels only resets while this is true. Omit for the
     * routed billing page so selection always tracks the latest saved state.
     */
    isOpen?: boolean;
}

/**
 * Shared billing state for the routed billing page. The optional `isOpen` gate is
 * retained so a future compact surface can reuse the same selection-reset behavior
 * without reintroducing duplicate billing logic.
 */
export function useBillingState({ isOpen }: Options = {}) {
    const { data: billing, isLoading } = useBillingStatus();
    const { data: plan } = usePlan();
    const { data: channelsData, isLoading: channelsLoading } = useChannels();

    const tier = billing?.tier ?? plan?.tier ?? 'free';
    const isPaid = tier !== 'free';
    const paidTier = isPaid ? (tier as Exclude<PlanTier, 'free'>) : null;
    const allChannels = useMemo(() => channelsData?.data ?? [], [channelsData?.data]);
    const channelCount = plan?.channelCount ?? 1;
    const activatedIds = useMemo(() => plan?.activatedChannelIds ?? [], [plan?.activatedChannelIds]);
    const fallbackChannelId = allChannels[0]?.id ?? plan?.lockedChannelId ?? 1;

    const currentChannelIds = useMemo(
        () =>
            normalizeChannelIds(
                activatedIds.length > 0
                    ? activatedIds
                    : allChannels.slice(0, channelCount).map((channel) => channel.id),
            ),
        [activatedIds, allChannels, channelCount],
    );

    const [selectedChannels, setSelectedChannels] = useState<Set<number>>(
        new Set(currentChannelIds),
    );

    const [prevCurrentChannelIds, setPrevCurrentChannelIds] = useState(currentChannelIds);
    const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
    if (prevCurrentChannelIds !== currentChannelIds || prevIsOpen !== isOpen) {
        setPrevCurrentChannelIds(currentChannelIds);
        setPrevIsOpen(isOpen);
        if (isOpen === undefined || isOpen) {
            setSelectedChannels(new Set(currentChannelIds));
        }
    }

    const proposedChannelIds = useMemo(
        () => normalizeChannelIds(Array.from(selectedChannels)),
        [selectedChannels],
    );
    const proposedChannelCount = proposedChannelIds.length;
    const hasChannelSelection = proposedChannelCount > 0;
    const hasChannelChange = !sameIds(proposedChannelIds, currentChannelIds);
    const isChannelAddition = proposedChannelCount > channelCount;
    const isChannelReduction = proposedChannelCount > 0 && proposedChannelCount < channelCount;

    const proposedTotal =
        tier === 'free'
            ? 0
            : (billing?.pricing.basePrice ?? 0) +
              Math.max(0, proposedChannelCount - 1) * (billing?.pricing.addonPricePerChannel ?? 0);

    const pendingCheckoutUrl =
        billing?.pendingChange?.status === 'pending_checkout'
            ? billing.pendingChange.checkoutUrl
            : null;
    const hasPendingCheckout = billing?.pendingChange?.status === 'pending_checkout';
    const pendingEffectiveDate =
        billing?.pendingChange?.effectiveAt ?? billing?.cancelScheduledAt ?? null;

    const scheduledChangeNeedsCheckout = useMemo(() => {
        // Intentional: compares the effective date against the current wall-clock time.
        // Date.now() is safe here — it is a read-only snapshot, not a side effect.
        const now = Date.now();
        return Boolean(
            billing?.pendingChange &&
                (billing.pendingChange.kind === 'downgrade' ||
                    billing.pendingChange.kind === 'remove_channels') &&
                billing.pendingChange.effectiveAt &&
                new Date(billing.pendingChange.effectiveAt).getTime() <= now,
        );
    }, [billing]);

    const upgradeTarget: Exclude<PlanTier, 'free'> | null =
        tier === 'free'
            ? 'starter'
            : tier === 'starter'
              ? 'pro'
              : tier === 'pro'
                ? 'plus'
                : null;

    /**
     * Toggles a single channel in the local selection set. Does not persist
     * to the server — the caller must follow up with `saveActivatedChannels`.
     */
    const toggleChannel = (id: number) => {
        setSelectedChannels((previous) => {
            const next = new Set(previous);
            if (next.has(id)) {
                next.delete(id);
            } else {
                next.add(id);
            }
            return next;
        });
    };

    // Falls back through proposed → current → default channel so callers never
    // pass an empty channel list to a checkout or schedule-change request.
    const resolveCheckoutChannelIds = () =>
        proposedChannelIds.length > 0
            ? proposedChannelIds
            : currentChannelIds.length > 0
              ? currentChannelIds
              : [fallbackChannelId];

    return {
        // Loading
        isLoading,
        channelsLoading,
        // Raw data (exposed so components can read fields not covered by derived values)
        billing,
        plan,
        // Tier
        tier,
        isPaid,
        paidTier,
        // Channels
        allChannels,
        channelCount,
        fallbackChannelId,
        currentChannelIds,
        // Selection
        selectedChannels,
        setSelectedChannels,
        toggleChannel,
        proposedChannelIds,
        proposedChannelCount,
        hasChannelSelection,
        hasChannelChange,
        isChannelAddition,
        isChannelReduction,
        // Pricing
        proposedTotal,
        // Pending state
        pendingCheckoutUrl,
        hasPendingCheckout,
        pendingEffectiveDate,
        scheduledChangeNeedsCheckout,
        // Tier progression
        upgradeTarget,
        // Helpers
        resolveCheckoutChannelIds,
    };
}
