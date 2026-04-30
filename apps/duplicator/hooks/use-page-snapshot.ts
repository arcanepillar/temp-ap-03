import useSWR from 'swr';
import type { FilteredSnapshot } from '@/types';

const fetcher = (url: string) => fetch(url).then((r) => r.json());

/**
 * The snapshot key is shared between the page editor and mutation callers so they can
 * revalidate the exact destination snapshot that was just saved.
 */
export function buildPageSnapshotKey(
    channelId: number,
    templateFile: string | null,
    entityId: string | null,
) {
    if (!templateFile) return null;

    const params = new URLSearchParams({ channel_id: String(channelId) });
    params.set('template_file', templateFile);
    if (entityId) params.set('entity_id', entityId);
    return `/api/bc/page-snapshot?${params.toString()}`;
}

/**
 * Disables `keepPreviousData` so switching pages/templates never leaves the previous
 * destination snapshot visible while the new one is loading.
 */
export function usePageSnapshot(
    channelId: number,
    templateFile: string | null,
    entityId: string | null,
) {
    const key = buildPageSnapshotKey(channelId, templateFile, entityId);
    return useSWR<FilteredSnapshot>(key, fetcher, {
        keepPreviousData: false,
    });
}
