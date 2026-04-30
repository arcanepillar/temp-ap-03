import useSWR from 'swr';

const fetcher = (url: string) => fetch(url).then((r) => r.json());

export interface DuplicationLogEntry {
    id: number;
    storeHash: string;
    channelId: number;
    sourceTemplate: string;
    sourceEntity: string | null;
    destTemplate: string;
    destEntity: string | null;
    widgetsCopied: number;
    mode: string;
    status: string;
    errorMessage: string | null;
    createdAt: string;
}

/**
 * History is drawer-driven, so callers can disable the fetch entirely until the UI
 * actually needs the data.
 */
export function useDuplicationHistory(enabled: boolean) {
    return useSWR<{ data: DuplicationLogEntry[] }>(
        enabled ? '/api/history' : null,
        fetcher,
    );
}
