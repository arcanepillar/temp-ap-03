'use client';

import {
    AppShellProvider as SharedAppShellProvider,
    useAppShell as useSharedAppShell,
} from '@arcane/app-shell';
import { useEffect, type PropsWithChildren } from 'react';
import { usePlan } from '@/hooks/use-plan';
import type { PlanInfo } from '@/types';

const getActivatedIds = (plan: PlanInfo) => plan.activatedChannelIds;
const getLockedId = (plan: PlanInfo) => plan.lockedChannelId;

/**
 * Syncs the active channelId into ?channel= on the URL so withContext() always
 * forwards the current channel to the next page and AppShellProvider can seed
 * from it on mount without waiting for plan data.
 */
function ChannelUrlSync() {
    const { channelId, channelReady } = useSharedAppShell<PlanInfo>();

    useEffect(() => {
        if (!channelReady) return;
        const url = new URL(window.location.href);
        if (url.searchParams.get('channel') === String(channelId)) return;
        url.searchParams.set('channel', String(channelId));
        window.history.replaceState(null, '', url.toString());
    }, [channelId, channelReady]);

    return null;
}

/**
 * Provides plan state and active channel to all routes. Channel seeds from
 * ?channel=N (set by /api/load from the BC signed payload). When that param
 * is absent the shared provider waits for plan data and corrects to the first
 * covered channel before marking channelReady=true. Hooks suspend their SWR
 * keys until channelReady so no request fires against an uncovered channel.
 * ChannelUrlSync keeps ?channel= in the URL in sync with the active channel
 * so withContext() always forwards the correct channel on navigation.
 *
 * Sits inside SessionProvider in the root layout so SWR and the BC SDK are ready.
 */
export function AppShellProvider({ children }: PropsWithChildren) {
    const { data: plan } = usePlan();

    return (
        <SharedAppShellProvider<PlanInfo>
            plan={plan}
            getActivatedIds={getActivatedIds}
            getLockedId={getLockedId}
        >
            <ChannelUrlSync />
            {children}
        </SharedAppShellProvider>
    );
}

export const useAppShell = () => useSharedAppShell<PlanInfo>();
