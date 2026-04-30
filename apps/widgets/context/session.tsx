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
import { useSearchParams } from 'next/navigation';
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
 * `useSearchParams()` participates in Next.js request-time rendering, so keep it behind
 * a Suspense boundary and expose only the stable app context the client needs.
 */
function SessionInner({ children }: PropsWithChildren) {
    const searchParams = useSearchParams();
    const context = searchParams?.get('context') ?? '';

    useEffect(() => {
        // BigCommerce injects the embedded-app shell after mount; this should never run
        // during server rendering.
        bigCommerceSDK();
    }, []);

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
    }, [context]);

    const value = useMemo(() => ({
        isReady: true,
        context,
        withContext,
    }), [context, withContext]);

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
