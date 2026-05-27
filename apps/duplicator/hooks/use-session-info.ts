import useSWR from 'swr';

const fetcher = (url: string) => fetch(url).then((r) => r.json());

/**
 * Returns the current session's storeHash. Used by the import panel to detect
 * cross-store imports (file's storeHash ≠ active store) and trigger widget UUID remapping.
 */
export function useSessionInfo() {
    return useSWR<{ storeHash: string }>('/api/session-info', fetcher, {
        revalidateOnFocus: false,
    });
}
