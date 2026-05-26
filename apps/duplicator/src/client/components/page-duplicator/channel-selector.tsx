'use client';

import { ChannelSelector as ChannelSelectorUI } from '@arcane/ui';
import { useChannels } from '@/hooks/use-channels';
import { useHydrated } from '@/hooks/use-hydrated';
import type { PlanInfo } from '@/types';

interface Props {
    value: number;
    onChange: (channelId: number) => void;
    plan: PlanInfo | undefined;
}

/**
 * Thin app wrapper around `@arcane/ui`'s presentational `ChannelSelector`. Owns the
 * `useChannels` and `useHydrated` hooks so callers pass only plan info and the
 * selected channelId.
 */
export function ChannelSelector({ value, onChange, plan }: Props) {
    const isHydrated = useHydrated();
    const { data, isLoading } = useChannels();

    return (
        <ChannelSelectorUI
            value={value}
            onChange={onChange}
            channels={data?.data ?? []}
            isLoading={!isHydrated || isLoading}
            plan={plan}
        />
    );
}
