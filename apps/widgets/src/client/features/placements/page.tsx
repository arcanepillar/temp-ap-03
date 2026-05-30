'use client';

import { useState, useCallback } from 'react';
import {
    DndContext,
    PointerSensor,
    KeyboardSensor,
    useSensor,
    useSensors,
    closestCenter,
    type DragEndEvent,
} from '@dnd-kit/core';
import {
    SortableContext,
    sortableKeyboardCoordinates,
    verticalListSortingStrategy,
    arrayMove,
} from '@dnd-kit/sortable';
import { restrictToVerticalAxis, restrictToParentElement } from '@dnd-kit/modifiers';
import { History, Layers, List, MapPin } from 'lucide-react';
import { useSWRConfig } from 'swr';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAppShell } from '@/context/app-shell';
import { useSession } from '@/context/session';
import { useRouter } from '@/lib/navigation';
import { useChannels } from '@/hooks/use-channels';
import { usePlacements, useAllPlacements, usePlacementMutations, type PlacementRow } from '@/hooks/use-placements';
import { SortablePlacementCard } from '@/src/client/components/placements/sortable-placement-card';

type ViewMode = 'active' | 'history' | 'all-channels';

function formatDate(iso: string) {
    return new Intl.DateTimeFormat(undefined, {
        month: 'short', day: 'numeric', year: 'numeric',
        hour: 'numeric', minute: '2-digit',
    }).format(new Date(iso));
}

// Mutable local sort state for optimistic reorder within each region.
function useRegionOrder(items: PlacementRow[]) {
    const [orderedIds, setOrderedIds] = useState<number[] | null>(null);
    const sourceIds = items.map((p) => p.id);
    // After a revalidation the SWR list is authoritative — reset local order.
    const activeIds = orderedIds ?? sourceIds;
    const orderedItems = activeIds
        .map((id) => items.find((p) => p.id === id))
        .filter(Boolean) as PlacementRow[];
    return { orderedItems, activeIds, setOrderedIds };
}

interface RegionGroupProps {
    items: PlacementRow[];
    channels: { id: number; name: string }[];
    storeHash?: string;
    channelId?: number;
    onUpdate: (id: number, data: { label?: string | null; sortOrder?: number; overrideJson?: object | null }) => Promise<unknown>;
    onDelete: (id: number) => Promise<void>;
    onCopy: (id: number, targetChannelId: number) => Promise<unknown>;
    onReorder: (orderedIds: number[]) => Promise<void>;
}

function RegionGroup({ items, channels, storeHash, channelId, onUpdate, onDelete, onCopy, onReorder }: RegionGroupProps) {
    const { orderedItems, activeIds, setOrderedIds } = useRegionOrder(items);

    const sensors = useSensors(
        useSensor(PointerSensor),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );

    const handleDragEnd = useCallback(async (event: DragEndEvent) => {
        const { active, over } = event;
        if (!over || active.id === over.id) return;

        const oldIndex = activeIds.indexOf(active.id as number);
        const newIndex = activeIds.indexOf(over.id as number);
        const newOrder = arrayMove(activeIds, oldIndex, newIndex);

        // Optimistic update so the UI doesn't snap back while the request is in flight.
        setOrderedIds(newOrder);
        try {
            await onReorder(newOrder);
        } catch {
            setOrderedIds(null); // Roll back on failure.
            toast.error('Failed to save new order.');
        }
    }, [activeIds, onReorder, setOrderedIds]);

    return (
        <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            modifiers={[restrictToVerticalAxis, restrictToParentElement]}
            onDragEnd={handleDragEnd}
        >
            <SortableContext items={activeIds} strategy={verticalListSortingStrategy}>
                <div className="flex flex-col gap-2">
                    {orderedItems.map((p) => (
                        <SortablePlacementCard
                            key={p.id}
                            placement={p}
                            channels={channels}
                            storeHash={storeHash}
                            channelId={channelId ?? p.channelId}
                            onUpdate={onUpdate}
                            onDelete={onDelete}
                            onCopy={onCopy}
                        />
                    ))}
                </div>
            </SortableContext>
        </DndContext>
    );
}

export default function PlacementsPage() {
    const { channelId, plan } = useAppShell();
    const { withContext } = useSession();
    const router = useRouter();
    const { mutate } = useSWRConfig();
    const { data: placementsData, isLoading, error } = usePlacements();
    const { data: allPlacementsData, isLoading: allLoading, error: allError } = useAllPlacements();
    const { updatePlacement, deletePlacement, copyToChannel, reorderPlacements } = usePlacementMutations();
    const { data: channelsData } = useChannels();
    const [view, setView] = useState<ViewMode>('active');

    const navTo = (path: string) => {
        const nav = withContext(path);
        const qs = nav.query ? '?' + new URLSearchParams(nav.query).toString() : '';
        router.push(nav.pathname + qs);
    };

    const placements = Array.isArray(placementsData) ? placementsData : [];
    const allPlacements = Array.isArray(allPlacementsData) ? allPlacementsData : [];
    const channels = (channelsData?.data ?? []).map((c) => ({ id: c.id, name: c.name }));
    const channelMap = new Map(channels.map((c) => [c.id, c.name]));
    const storeHash = plan?.storeHash;
    const canViewHistory = plan?.tier === 'starter' || plan?.tier === 'pro' || plan?.tier === 'plus';
    const hasMultipleChannels = channels.length > 1;

    // Group placements by "pageTemplate · regionName" for DnD — each region is an
    // independent sortable list.
    const grouped = placements.reduce<Record<string, PlacementRow[]>>((acc, p) => {
        const key = `${p.pageTemplate}\x00${p.regionName}`;
        (acc[key] ??= []).push(p);
        return acc;
    }, {});

    // Group all-channel placements by "channelId · pageTemplate · regionName".
    const groupedAll = allPlacements.reduce<Record<string, PlacementRow[]>>((acc, p) => {
        const key = `${p.channelId}\x00${p.pageTemplate}\x00${p.regionName}`;
        (acc[key] ??= []).push(p);
        return acc;
    }, {});

    const history = [...placements].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

    return (
        <div className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto max-w-2xl">
                {/* Header */}
                <div className="mb-6 flex items-start justify-between gap-4">
                    <div>
                        <h1 className="text-base font-semibold">Placements</h1>
                        <p className="mt-1 text-sm text-muted-foreground">
                            {view === 'all-channels'
                                ? 'All channels — widget placements across every channel.'
                                : `Active widget placements for ${channelMap.get(channelId ?? 0) ?? `channel #${channelId}`}.`}
                        </p>
                    </div>
                    <div className="flex items-center gap-1 rounded-lg border border-border p-0.5">
                        <Button
                            variant={view === 'active' ? 'secondary' : 'ghost'}
                            size="sm"
                            onClick={() => setView('active')}
                            className="h-7 gap-1.5 text-xs"
                        >
                            <List className="size-3.5" />
                            Active
                        </Button>
                        {canViewHistory && (
                            <Button
                                variant={view === 'history' ? 'secondary' : 'ghost'}
                                size="sm"
                                onClick={() => setView('history')}
                                className="h-7 gap-1.5 text-xs"
                            >
                                <History className="size-3.5" />
                                History
                            </Button>
                        )}
                        {hasMultipleChannels && (
                            <Button
                                variant={view === 'all-channels' ? 'secondary' : 'ghost'}
                                size="sm"
                                onClick={() => setView('all-channels')}
                                className="h-7 gap-1.5 text-xs"
                            >
                                <Layers className="size-3.5" />
                                All channels
                            </Button>
                        )}
                    </div>
                </div>

                {isLoading && (
                    <div className="flex flex-col gap-3">
                        {[...Array(3)].map((_, i) => (
                            <Skeleton key={i} className="h-16 w-full rounded-lg" />
                        ))}
                    </div>
                )}

                {error && (
                    <div className="flex flex-col items-center gap-3 py-8 text-center">
                        <p className="text-sm text-destructive">Failed to load. Check your connection.</p>
                        <Button size="sm" variant="outline" onClick={() => mutate((key: unknown) => typeof key === 'string' && key.startsWith('/api/placements'))}>
                            Retry
                        </Button>
                    </div>
                )}

                {/* ── Active view ── */}
                {!isLoading && !error && view === 'active' && (
                    <>
                        {placements.length === 0 && (
                            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border py-12 text-center">
                                <MapPin className="size-8 text-muted-foreground/40" />
                                <div>
                                    <p className="text-sm font-medium">No placements yet</p>
                                    <p className="mt-1 text-xs text-muted-foreground">Add a placement to put a widget on a page.</p>
                                </div>
                                <Button size="sm" onClick={() => navTo('/placements/new')}>Add Placement</Button>
                            </div>
                        )}
                        {Object.entries(grouped).map(([key, items]) => {
                            const [pageTemplate, regionName] = key.split('\x00');
                            return (
                                <div key={key} className="mb-6">
                                    <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                        {pageTemplate} · {regionName}
                                    </h2>
                                    <RegionGroup
                                        items={items}
                                        onUpdate={updatePlacement}
                                        channels={channels}
                                        storeHash={storeHash}
                                        channelId={channelId ?? undefined}
                                        onDelete={deletePlacement}
                                        onCopy={copyToChannel}
                                        onReorder={reorderPlacements}
                                    />
                                </div>
                            );
                        })}
                    </>
                )}

                {/* ── History view (Starter+) ── */}
                {!isLoading && !error && view === 'history' && (
                    <>
                        {history.length === 0 && (
                            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border py-12 text-center">
                                <History className="size-8 text-muted-foreground/40" />
                                <div>
                                    <p className="text-sm font-medium">No placement history yet</p>
                                    <p className="mt-1 text-xs text-muted-foreground">A log of placements will appear here once you add some.</p>
                                </div>
                            </div>
                        )}
                        <div className="flex flex-col gap-2">
                            {history.map((p) => (
                                <div
                                    key={p.id}
                                    className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3"
                                >
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-medium">
                                            {p.label || p.regionName}
                                        </p>
                                        <p className="mt-0.5 text-xs text-muted-foreground">
                                            {p.pageTemplate} · {p.regionName}
                                            {p.entityId ? ` · ID ${p.entityId}` : ''}
                                        </p>
                                    </div>
                                    <div className="shrink-0 text-right">
                                        <p className="text-xs text-muted-foreground">
                                            Added {formatDate(p.createdAt)}
                                        </p>
                                        {p.updatedAt !== p.createdAt && (
                                            <p className="text-xs text-muted-foreground">
                                                Updated {formatDate(p.updatedAt)}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </>
                )}

                {/* ── All channels view ── */}
                {view === 'all-channels' && (
                    <>
                        {allLoading && (
                            <div className="flex flex-col gap-3">
                                {[...Array(3)].map((_, i) => (
                                    <Skeleton key={i} className="h-16 w-full rounded-lg" />
                                ))}
                            </div>
                        )}
                        {allError && (
                            <div className="flex flex-col items-center gap-3 py-8 text-center">
                                <p className="text-sm text-destructive">Failed to load. Check your connection.</p>
                                <Button size="sm" variant="outline" onClick={() => mutate('/api/placements?channel_id=all')}>
                                    Retry
                                </Button>
                            </div>
                        )}
                        {!allLoading && !allError && allPlacements.length === 0 && (
                            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border py-12 text-center">
                                <MapPin className="size-8 text-muted-foreground/40" />
                                <div>
                                    <p className="text-sm font-medium">No placements yet across any channel</p>
                                    <p className="mt-1 text-xs text-muted-foreground">Add a placement to put a widget on a page.</p>
                                </div>
                                <Button size="sm" onClick={() => navTo('/placements/new')}>Add Placement</Button>
                            </div>
                        )}
                        {!allLoading && !allError && Object.entries(groupedAll).map(([key, items]) => {
                            const [chId, pageTemplate, regionName] = key.split('\x00');
                            const channelName = channelMap.get(Number(chId)) ?? `Channel #${chId}`;
                            return (
                                <div key={key} className="mb-6">
                                    <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                        {channelName} · {pageTemplate} · {regionName}
                                    </h2>
                                    <RegionGroup
                                        items={items}
                                        onUpdate={updatePlacement}
                                        channels={channels}
                                        storeHash={storeHash}
                                        onDelete={deletePlacement}
                                        onCopy={copyToChannel}
                                        onReorder={reorderPlacements}
                                    />
                                </div>
                            );
                        })}
                    </>
                )}

                {/* Upsell for free plan */}
                {!isLoading && !canViewHistory && view === 'active' && placements.length > 0 && (
                    <div className="mt-8 rounded-lg border border-dashed border-border px-4 py-5 text-center">
                        <p className="text-sm font-medium">Placement history</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                            Upgrade to Starter or higher to see a timestamped log of all placements.
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}
