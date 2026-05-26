/**
 * @module use-placements
 *
 * SWR data layer for widget placements. Hooks read from the server;
 * mutations go through `usePlacementMutations` which invalidates all
 * placement cache keys after every write.
 *
 * Channel scoping: most reads are scoped to the active channel from the app
 * shell. `useAllPlacements` bypasses channel scoping for the cross-channel view.
 */
import useSWR, { useSWRConfig } from 'swr';
import { useCallback } from 'react';
import { useAppShell } from '@/context/app-shell';

// API calls use plain URLs — cookie auth is automatic. withContext is only for navigation.
const fetcher = (url: string) => fetch(url).then((r) => r.json());

export type PlacementRow = {
    id: number;
    storeHash: string;
    channelId: number;
    pageTemplate: string;
    entityId: string | null;
    regionName: string;
    sortOrder: number;
    label: string | null;
    overrideJson: unknown;
    bcPlacementUuid: string | null;
    merchantWidgetTemplateId: number;
    createdAt: string;
    updatedAt: string;
};

/**
 * Lists placements for the currently active channel, optionally filtered to a
 * specific page template. Refreshes automatically when `channelId` changes.
 */
export function usePlacements(pageTemplate?: string) {
    const { channelId, channelReady } = useAppShell();
    const qs = new URLSearchParams({ channel_id: String(channelId) });
    if (pageTemplate) qs.set('page_template', pageTemplate);

    // Suspend until the channel is confirmed — avoids a request to channel 1
    // when the merchant's plan covers a different channel.
    return useSWR<PlacementRow[]>(channelReady ? `/api/placements?${qs.toString()}` : null, fetcher);
}

/**
 * Fetches placements across all channels for the cross-channel view.
 * The server returns every placement for the store regardless of channel.
 */
export function useAllPlacements() {
    return useSWR<PlacementRow[]>('/api/placements?channel_id=all', fetcher);
}

/**
 * Returns all write operations for placements. Mutations are wrapped in
 * `useCallback` so identity is stable across renders, enabling consumers to
 * use them safely in their own `useCallback` dependency arrays.
 * Every mutation ends with a broadcast revalidation of all /api/placements keys.
 */
export function usePlacementMutations() {
    const { mutate } = useSWRConfig();

    /**
     * Broadcast-invalidates all SWR placement cache keys so both the
     * channel-scoped list and the all-channels view stay in sync after any write.
     */
    const revalidate = useCallback(() => {
        return mutate((key: unknown) => typeof key === 'string' && key.startsWith('/api/placements'));
    }, [mutate]);

    const createPlacement = useCallback(async (data: {
        channelId: number;
        pageTemplate: string;
        entityId?: string | null;
        regionName: string;
        sortOrder?: number;
        label?: string | null;
        overrideJson?: object | null;
        merchantWidgetTemplateId: number;
    }) => {
        const res = await fetch('/api/placements', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to create placement.');
        }
        await revalidate();
        return res.json() as Promise<PlacementRow>;
    }, [revalidate]);

    const updatePlacement = useCallback(async (
        id: number,
        data: { label?: string | null; sortOrder?: number; overrideJson?: object | null },
    ) => {
        const res = await fetch(`/api/placements/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to update placement.');
        }
        await revalidate();
        return res.json() as Promise<PlacementRow>;
    }, [revalidate]);

    const deletePlacement = useCallback(async (id: number) => {
        const res = await fetch(`/api/placements/${id}`, { method: 'DELETE' });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to delete placement.');
        }
        await revalidate();
    }, [revalidate]);

    const copyToChannel = useCallback(async (id: number, targetChannelId: number) => {
        const res = await fetch(`/api/placements/${id}/copy`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ targetChannelId }),
        });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to copy placement.');
        }
        await revalidate();
        return res.json() as Promise<PlacementRow>;
    }, [revalidate]);

    const reorderPlacements = useCallback(async (orderedIds: number[]) => {
        const res = await fetch('/api/placements/reorder', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderedIds }),
        });
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.message ?? 'Failed to reorder placements.');
        }
        await revalidate();
    }, [revalidate]);

    return { createPlacement, updatePlacement, deletePlacement, copyToChannel, reorderPlacements };
}
