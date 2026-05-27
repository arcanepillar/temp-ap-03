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

export interface DuplicationHistoryFilters {
    /** Filter by outcome — undefined means all. */
    status?: 'success' | 'failed';
    /** Limit to entries within the last N days — undefined means all time. */
    days?: number;
}

/**
 * Fetches duplication history scoped to the merchant's selected channel.
 * `enabled` allows callers to defer the fetch until the history page is actually mounted.
 * Filter params are included in the SWR key so changing them re-fetches automatically.
 */
export function useDuplicationHistory(
    enabled: boolean,
    channelId: number,
    filters: DuplicationHistoryFilters = {},
) {
    const params = new URLSearchParams({ channelId: String(channelId) });
    if (filters.status) params.set('status', filters.status);
    if (filters.days) params.set('days', String(filters.days));

    return useSWR<{ data: DuplicationLogEntry[] }>(
        enabled ? `/api/history?${params.toString()}` : null,
        fetcher,
    );
}
