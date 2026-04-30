import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
    PointerSensor,
    useSensor,
    useSensors,
    type DragEndEvent,
    type DragOverEvent,
    type DragStartEvent,
} from '@dnd-kit/core';
import {
    createDraftLayout,
    createDraftRegionItem,
    draftRegionItemToNode,
    ensureRegion,
    findDraftLocation,
    findDraftLocationByStagingId,
    insertDropzoneWidget,
    insertRegionItem,
    removeDraftEntity,
} from '@/lib/services/destination-draft';
import type { DraftRegion, DraftRegionItem, DragSourceData } from '@/types';
import { DEST_REGION_PREFIX, DRAFT_ID_PREFIX, fromDestId, isDraftWidget, SRC_ID_PREFIX } from '@/types';

// ── Drop target types and resolution ─────────────────────────────────────────

type RegionTarget = { kind: 'region'; regionName: string; insertBeforeDraftId?: string };
type DropzoneTarget = {
    kind: 'dropzone';
    regionName: string;
    layoutDraftId: string;
    dropzoneId: string;
    insertBeforeDraftId?: string;
};
type DropTarget = RegionTarget | DropzoneTarget;

type OverData =
    | { type?: 'draft-region'; regionName?: string }
    | { type?: 'draft-region-widget' | 'draft-layout-item'; regionName?: string; draftId?: string }
    | { type?: 'draft-layout-dropzone'; regionName?: string; layoutDraftId?: string; dropzoneId?: string }
    | { type?: 'draft-layout-widget'; regionName?: string; layoutDraftId?: string; dropzoneId?: string; draftId?: string };

function resolveDropTarget(overId: string, overData: OverData | undefined): DropTarget | undefined {
    switch (overData?.type) {
        case 'draft-region':
            return overData.regionName ? { kind: 'region', regionName: overData.regionName } : undefined;
        case 'draft-region-widget':
        case 'draft-layout-item':
            return overData.regionName && overData.draftId
                ? { kind: 'region', regionName: overData.regionName, insertBeforeDraftId: overData.draftId }
                : undefined;
        case 'draft-layout-dropzone':
            return overData.regionName && overData.layoutDraftId && overData.dropzoneId
                ? { kind: 'dropzone', regionName: overData.regionName, layoutDraftId: overData.layoutDraftId, dropzoneId: overData.dropzoneId }
                : undefined;
        case 'draft-layout-widget':
            return overData.regionName && overData.layoutDraftId && overData.dropzoneId && overData.draftId
                ? { kind: 'dropzone', regionName: overData.regionName, layoutDraftId: overData.layoutDraftId, dropzoneId: overData.dropzoneId, insertBeforeDraftId: overData.draftId }
                : undefined;
        default:
            if (overId.startsWith(DEST_REGION_PREFIX)) {
                return { kind: 'region', regionName: fromDestId(overId) };
            }
            return undefined;
    }
}

function insertIntoTarget(regions: DraftRegion[], target: DropTarget, item: DraftRegionItem): DraftRegion[] {
    if (target.kind === 'region') {
        return insertRegionItem(regions, target.regionName, item, target.insertBeforeDraftId);
    }
    if (!isDraftWidget(item)) return regions;
    return insertDropzoneWidget(regions, target.layoutDraftId, target.dropzoneId, item, target.insertBeforeDraftId);
}

// ── Hook ──────────────────────────────────────────────────────────────────────

interface Options {
    destinationDraftRegions: DraftRegion[];
    setDestinationDraftRegions: (update: DraftRegion[] | ((prev: DraftRegion[]) => DraftRegion[])) => void;
}

/**
 * Encapsulates all dnd-kit wiring for the widget editor: sensors, drag start/over/end
 * handlers, and the active-item overlay state. The caller provides the current draft
 * regions (read) and the setter (write) — the hook owns nothing about the draft shape,
 * only the in-flight drag gesture.
 */
export function useDragDrop({ destinationDraftRegions, setDestinationDraftRegions }: Options) {
    const [activeDragData, setActiveDragData] = useState<DragSourceData | null>(null);
    const [activeDraftItem, setActiveDraftItem] = useState<DraftRegionItem | null>(null);

    // Ref so handleDragStart can read the latest draft state without appearing in a
    // dependency array. Updated in useLayoutEffect so the ref is current before the
    // browser paints and before any drag event can fire.
    const draftRegionsRef = useRef(destinationDraftRegions);
    useLayoutEffect(() => {
        draftRegionsRef.current = destinationDraftRegions;
    });

    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

    const handleDragStart = (event: DragStartEvent) => {
        const activeId = String(event.active.id);
        if (activeId.startsWith(SRC_ID_PREFIX)) {
            const srcData = event.active.data.current as DragSourceData | undefined;
            if (srcData?.type === 'source-widget' || srcData?.type === 'source-layout') {
                setActiveDragData(srcData);
            }
            return;
        }
        if (activeId.startsWith(DRAFT_ID_PREFIX)) {
            const location = findDraftLocation(draftRegionsRef.current, activeId);
            setActiveDraftItem(location?.item ?? null);
        }
    };

    /**
     * Live cross-region move: fires while dragging so the destination SortableContext
     * includes the dragged item and renders correct displacement animation. Only handles
     * cross-region transitions — within-region reorder stays in onDragEnd to avoid
     * fighting with the pointer position on release.
     */
    const handleDragOver = useCallback(
        (event: DragOverEvent) => {
            const { active, over } = event;
            if (!over) return;
            const activeId = String(active.id);
            if (!activeId.startsWith(DRAFT_ID_PREFIX)) return;
            const overId = String(over.id);
            if (activeId === overId) return;
            const overData = over.data.current as OverData | undefined;
            const target = resolveDropTarget(overId, overData);
            // Only act on region targets — dropzone cross-region drag is not supported.
            if (!target || target.kind === 'dropzone') return;
            setDestinationDraftRegions((prev) => {
                const activeLocation = findDraftLocation(prev, activeId);
                if (!activeLocation) return prev;
                if (activeLocation.regionName === target.regionName) return prev; // within-region: skip
                if (target.insertBeforeDraftId === activeLocation.item.draftId) return prev;
                return insertIntoTarget(removeDraftEntity(prev, activeId), target, activeLocation.item);
            });
        },
        [setDestinationDraftRegions],
    );

    const handleDragEnd = (event: DragEndEvent) => {
        setActiveDragData(null);
        setActiveDraftItem(null);
        const { active, over } = event;
        if (!over) return;
        const activeId = String(active.id);
        const overId = String(over.id);
        const overData = over.data.current as OverData | undefined;
        const target = resolveDropTarget(overId, overData);
        if (!target) return;

        if (activeId.startsWith(SRC_ID_PREFIX)) {
            const activeData = active.data.current as DragSourceData | undefined;
            if (!activeData) return;
            setDestinationDraftRegions((prev) => {
                const prepared = ensureRegion(prev, target.regionName);
                const existingLocation = findDraftLocationByStagingId(prepared, activeData.stagingId);
                if (existingLocation) {
                    if (target.insertBeforeDraftId === existingLocation.item.draftId) return prepared;
                    if (target.kind === 'dropzone' && !isDraftWidget(existingLocation.item)) return prepared;
                    return insertIntoTarget(removeDraftEntity(prepared, existingLocation.item.draftId), target, existingLocation.item);
                }
                const nextItem =
                    activeData.type === 'source-layout'
                        ? createDraftLayout(activeData.layout, { isNew: true, sourceRegionName: activeData.sourceRegionName, stagingId: activeData.stagingId })
                        : createDraftRegionItem(activeData.widget, { isNew: true, sourceRegionName: activeData.sourceRegionName, stagingId: activeData.stagingId });
                return insertIntoTarget(prepared, target, nextItem);
            });
            return;
        }

        if (!activeId.startsWith(DRAFT_ID_PREFIX) || activeId === overId) return;
        setDestinationDraftRegions((prev) => {
            const activeLocation = findDraftLocation(prev, activeId);
            if (!activeLocation) return prev;
            if (target.insertBeforeDraftId === activeLocation.item.draftId) return prev;
            if (target.kind === 'dropzone' && !isDraftWidget(activeLocation.item)) return prev;
            return insertIntoTarget(removeDraftEntity(prev, activeLocation.item.draftId), target, activeLocation.item);
        });
    };

    const activeDraftNode = activeDraftItem ? draftRegionItemToNode(activeDraftItem) : null;

    return {
        activeDragData,
        activeDraftNode,
        sensors,
        handleDragStart,
        handleDragOver,
        handleDragEnd,
    };
}
