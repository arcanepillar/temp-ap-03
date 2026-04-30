import { useSyncExternalStore } from 'react';

function subscribe() {
    return () => {};
}

/**
 * Hydration-safe boolean for components that depend on client-generated ids from Radix
 * or browser-only APIs. `useSyncExternalStore` keeps the server and first client render aligned.
 */
export function useHydrated() {
    return useSyncExternalStore(subscribe, () => true, () => false);
}
