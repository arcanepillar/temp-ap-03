import useSWR from 'swr';

const fetcher = (url: string) => fetch(url).then((r) => r.json());

export interface DuplicationLogEntry {
    id: number;
    storeHash: string;
    channelId: number;
    sourceTemplate: string;
    sourceEntity: string | null;
    sourceLabel: string | null;
    destTemplate: string;
    destEntity: string | null;
    destLabel: string | null;
    widgetsCopied: number;
    mode: string;
    status: string;
    errorMessage: string | null;
    createdAt: string;
}

/**
 * Fetches duplication history scoped to the merchant's selected channel.
 * `enabled` allows callers to defer the fetch until the history page is actually mounted.
 */
export function useDuplicationHistory(enabled: boolean, channelId: number) {
    return useSWR<{ data: DuplicationLogEntry[] }>(
        enabled ? `/api/history?channelId=${channelId}` : null,
        fetcher,
    );
}
