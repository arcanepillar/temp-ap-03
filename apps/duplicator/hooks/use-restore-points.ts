import useSWR from 'swr';

const fetcher = (url: string) => fetch(url).then((r) => r.json());

export interface RestorePointEntry {
    id: number;
    storeHash: string;
    channelId: number;
    templateFile: string;
    entityId: string | null;
    pageLabel: string | null;
    widgetCount: number;
    trigger: string;
    createdAt: string;
}

/**
 * Fetches restore points for a given channel. Disabled when `enabled` is false
 * so callers can defer the fetch until the user actually opens the restore page.
 */
export function useRestorePoints(enabled: boolean, channelId: number) {
    return useSWR<{ data: RestorePointEntry[] }>(
        enabled ? `/api/restore?channelId=${channelId}` : null,
        fetcher,
    );
}
