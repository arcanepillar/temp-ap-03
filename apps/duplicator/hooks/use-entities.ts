import useSWR from 'swr';

export interface EntityOption {
    id: number;
    name: string;
}

const fetcher = (url: string) => fetch(url).then((r) => {
    if (!r.ok) throw Object.assign(new Error(r.statusText), { status: r.status });
    return r.json();
});

/**
 * Fetches entity options for the current template/channel pair. Returning a null key
 * keeps SWR idle for templates like home/contact that do not require an entity picker.
 */
export function useEntities(entityType: string | null | undefined, channelId: number) {
    const key = entityType
        ? `/api/bc/entities?type=${entityType}&channel_id=${channelId}`
        : null;

    return useSWR<{ data: EntityOption[] }>(key, fetcher);
}
