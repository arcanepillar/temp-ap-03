/**
 * @module use-entities
 *
 * SWR hook that fetches catalog or content entities (products, categories,
 * pages, etc.) for the currently active template/channel pair. Used by
 * the placement form and entity selector to populate the entity picker.
 *
 * The fetcher surfaces HTTP status codes on the thrown error so the UI can
 * distinguish permission errors (401/403) from other failures and show a
 * scope-reinstall prompt instead of a generic "failed to load" message.
 */
import useSWR from 'swr';

/** Minimal normalised entity shape shared by all BC catalog/content endpoints. */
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
