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
    /** URL slug for the entity — populated for content pages, used for Page Builder deep-link. */
    entitySlug: string | null;
    regionName: string;
    sortOrder: number;
    label: string | null;
    overrideJson: unknown;
    bcPlacementUuid: string | null;
    widgetConfigId: number | null;
    merchantWidgetTemplateId: number | null;
    createdAt: string;
    updatedAt: string;
};

export function usePlacements(pageTemplate?: string) {
    const { channelId, channelReady } = useAppShell();
    const qs = new URLSearchParams({ channel_id: String(channelId) });
    if (pageTemplate) qs.set('page_template', pageTemplate);

    // Suspend until the channel is confirmed — avoids a request to channel 1
    // when the merchant's plan covers a different channel.
    return useSWR<PlacementRow[]>(channelReady ? `/api/placements?${qs.toString()}` : null, fetcher);
}

export function useAllPlacements() {
    return useSWR<PlacementRow[]>('/api/placements?channel_id=all', fetcher);
}

export function usePlacementMutations() {
    const { mutate } = useSWRConfig();

    const revalidate = useCallback(() => {
        return mutate((key: unknown) => typeof key === 'string' && key.startsWith('/api/placements'));
    }, [mutate]);

    const createPlacement = useCallback(async (data: {
        channelId: number;
        pageTemplate: string;
        entityId?: string | null;
        entitySlug?: string | null;
        regionName: string;
        sortOrder?: number;
        label?: string | null;
        overrideJson?: object | null;
        widgetConfigId?: number | null;
        merchantWidgetTemplateId?: number | null;
        status?: 'active' | 'inactive';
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
