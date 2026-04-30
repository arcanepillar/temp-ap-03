'use client';

import {
    createContext,
    useContext,
    useState,
    useMemo,
    type PropsWithChildren,
} from 'react';
import { usePlan } from '@/hooks/use-plan';
import type { PlanInfo } from '@/types';

interface AppShellContextValue {
    plan: PlanInfo | undefined;
    channelId: number;
    setChannelId: (id: number) => void;
}

const AppShellContext = createContext<AppShellContextValue>({
    plan: undefined,
    channelId: 1,
    setChannelId: () => {},
});

/**
 * Read ?channel=N from the URL without useSearchParams (which requires Suspense).
 * This runs only on the client so window is always available.
 */
function getInitialChannelId(): number {
    if (typeof window === 'undefined') return 1;
    const raw = new URLSearchParams(window.location.search).get('channel');
    const parsed = raw ? parseInt(raw, 10) : NaN;
    return Number.isNaN(parsed) ? 1 : parsed;
}

/**
 * Provides plan state and active channel to all routes. Channel defaults to 1 and
 * seeds from ?channel=N on first mount so navigating between routes preserves the
 * merchant's current channel selection.
 *
 * Sits inside SessionProvider in the root layout so SWR and the BC SDK are ready.
 */
export function AppShellProvider({ children }: PropsWithChildren) {
    const { data: plan } = usePlan();
    // Lazy initializer mirrors the getInitialTab pattern in PageDuplicator — runs once
    // on the client without needing an effect, avoiding a cascading re-render.
    const [channelId, setChannelId] = useState(getInitialChannelId);

    const value = useMemo(
        () => ({ plan, channelId, setChannelId }),
        [plan, channelId],
    );

    return (
        <AppShellContext.Provider value={value}>
            {children}
        </AppShellContext.Provider>
    );
}

export const useAppShell = () => useContext(AppShellContext);
