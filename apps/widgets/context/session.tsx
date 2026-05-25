'use client';

import {
    createContext,
    type PropsWithChildren,
    Suspense,
    useCallback,
    useContext,
    useEffect,
    useMemo,
} from 'react';
import { useSearchParams } from '@/lib/navigation';
import { bigCommerceSDK } from '../scripts/bcSdk';

interface SessionContextValue {
    isReady: boolean;
    context: string;
    withContext: (
        pathname: string,
        query?: Record<string, string | number | boolean | undefined>
    ) => {
        pathname: string;
        query?: Record<string, string>;
    };
}

const SessionContext = createContext<SessionContextValue>({
    isReady: false,
    context: '',
    withContext: (pathname: string) => ({ pathname }),
});

/**
 * Exposes only the stable app context the client needs, preserving the BigCommerce
 * context query parameter across internal SPA navigation.
 */
function SessionInner({ children }: PropsWithChildren) {
    const searchParams = useSearchParams();
    const context = searchParams?.get('context') ?? '';

    useEffect(() => {
        // BigCommerce injects the embedded-app shell after mount; this should never run
        // during server rendering.
        bigCommerceSDK();
    }, []);

    const channel = searchParams?.get('channel') ?? '';

    const withContext = useCallback((
        pathname: string,
        query?: Record<string, string | number | boolean | undefined>
    ) => {
        const nextQuery: Record<string, string> = {};

        // BigCommerce expects the `context` query param to survive internal navigation so
        // refreshes and deep links still resolve to the current store session.
        if (context) {
            nextQuery.context = context;
        }

        // Preserve the active channel across navigation so AppShellProvider always
        // reads the correct channel from the URL and never falls back to channel 1.
        if (channel) {
            nextQuery.channel = channel;
        }

        if (query) {
            Object.entries(query).forEach(([key, value]) => {
                if (value !== undefined && value !== null) {
                    nextQuery[key] = String(value);
                }
            });
        }

        return Object.keys(nextQuery).length
            ? { pathname, query: nextQuery }
            : { pathname };
    }, [context, channel]);

    const value = useMemo(() => ({
        isReady: true,
        context,
        withContext,
    }), [context, channel, withContext]);

    return (
        <SessionContext.Provider value={value}>
            {children}
        </SessionContext.Provider>
    );
}

const SessionProvider = ({ children }: PropsWithChildren) => (
    <Suspense>
        <SessionInner>{children}</SessionInner>
    </Suspense>
);

/**
 * Shared access to the current embedded-app context token and a helper for preserving
 * it across internal links/navigation payloads.
 */
export const useSession = () => useContext(SessionContext);

export default SessionProvider;
