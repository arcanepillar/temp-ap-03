'use client';

import { useState } from 'react';
import {
    DndContext,
    DragOverlay,
    useDroppable,
    useDraggable,
    type DragEndEvent,
    type DragStartEvent,
    PointerSensor,
    useSensor,
    useSensors,
} from '@dnd-kit/core';
import { AlertTriangle, Check, GripVertical, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Region, LayoutNode, WidgetNode } from '@/types';

/**
 * A flattened item extracted from source regions for display and drag purposes.
 * Layouts and widgets are treated uniformly — the user drags a named item
 * (which may represent a layout-with-dropzones or a bare widget) into a
 * destination region bucket.
 */
interface SourceItem {
    /** Stable id: `<sourceRegionName>:<index>` */
    id: string;
    /** Display name shown on the card. */
    name: string;
    /** 'layout' | 'widget' — controls the badge colour. */
    kind: 'layout' | 'widget';
    /** Number of nested widgets inside a layout (0 for bare widgets). */
    childCount: number;
    /** Original BC node, passed through unchanged to the published payload. */
    node: LayoutNode | WidgetNode;
    /** Region this item came from in the source JSON. */
    sourceRegionName: string;
}

interface Props {
    /** Regions from the imported JSON. */
    sourceRegions: Region[];
    /** Region names valid for the destination template (from /api/bc/regions). */
    destRegionNames: string[];
    /** Called with the final Region[] to publish. Unplaced items are excluded. */
    onApply: (regions: Region[]) => void;
    onCancel: () => void;
}

// ── helpers ───────────────────────────────────────────────────────────────────

/**
 * Flattens source regions into a list of draggable items. Each top-level child
 * (layout or widget) becomes one draggable card. Nested widgets inside layouts
 * are not broken apart — the whole layout is dragged as a unit.
 */
function flattenSourceItems(regions: Region[]): SourceItem[] {
    const items: SourceItem[] = [];
    for (const region of regions) {
        region.children.forEach((node, idx) => {
            const isLayout = node.type === 'layout' || ('dropzones' in node);
            const childCount = isLayout
                ? (node as LayoutNode).dropzones.reduce((n, dz) => n + dz.widgets.length, 0)
                : 0;
            items.push({
                id: `${region.name}:${idx}`,
                name: node.name || (isLayout ? 'Layout' : 'Widget'),
                kind: isLayout ? 'layout' : 'widget',
                childCount,
                node,
                sourceRegionName: region.name,
            });
        });
    }
    return items;
}

/**
 * Converts the placement map (destRegionName → SourceItem[]) back into a Region[]
 * suitable for publishing. Destination regions with no placed items are omitted.
 */
function buildFinalRegions(
    destRegionNames: string[],
    placements: Record<string, SourceItem[]>,
): Region[] {
    return destRegionNames
        .filter((name) => (placements[name]?.length ?? 0) > 0)
        .map((name) => ({
            name,
            children: placements[name].map((item) => item.node),
        }));
}

// ── sub-components ────────────────────────────────────────────────────────────

/**
 * Draggable card shown on the source (left) side. Fades when being dragged
 * so the user sees the ghost via DragOverlay.
 */
function DraggableItem({ item }: { item: SourceItem }) {
    const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: item.id });

    return (
        <div
            ref={setNodeRef}
            style={{ opacity: isDragging ? 0.35 : 1 }}
            className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm transition-opacity"
        >
            <button
                {...attributes}
                {...listeners}
                className="touch-none cursor-grab text-muted-foreground/50 hover:text-muted-foreground"
                aria-label="Drag"
            >
                <GripVertical className="size-4" />
            </button>
            <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{item.name}</p>
                {item.childCount > 0 && (
                    <p className="text-[10px] text-muted-foreground">
                        {item.childCount} widget{item.childCount !== 1 ? 's' : ''} inside
                    </p>
                )}
            </div>
            <span
                className={cn(
                    'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium',
                    item.kind === 'layout'
                        ? 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300'
                        : 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',
                )}
            >
                {item.kind}
            </span>
        </div>
    );
}

/** Ghost card rendered by DragOverlay while an item is being dragged. */
function DragGhostCard({ item }: { item: SourceItem }) {
    return (
        <div className="flex cursor-grabbing items-center gap-2 rounded-md border border-primary bg-background px-3 py-2 text-sm shadow-xl ring-1 ring-primary/30">
            <GripVertical className="size-4 text-primary" />
            <p className="truncate font-medium">{item.name}</p>
            <span
                className={cn(
                    'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium',
                    item.kind === 'layout'
                        ? 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300'
                        : 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',
                )}
            >
                {item.kind}
            </span>
        </div>
    );
}

/**
 * A destination region bucket. Accepts drops from the source panel and renders
 * placed items with an X to remove them back to the unplaced pool.
 */
function DestRegionBucket({
    regionName,
    items,
    onRemove,
}: {
    regionName: string;
    items: SourceItem[];
    onRemove: (itemId: string) => void;
}) {
    const { setNodeRef, isOver } = useDroppable({ id: `dest:${regionName}` });

    return (
        <div className="flex flex-col gap-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {regionName}
            </p>
            <div
                ref={setNodeRef}
                className={cn(
                    'min-h-14 rounded-lg border-2 border-dashed p-2 transition-[border-color,background-color,box-shadow] duration-150',
                    isOver
                        ? 'border-primary bg-primary/10 shadow-md'
                        : 'border-border/60 bg-muted/10',
                )}
            >
                {items.length === 0 ? (
                    <p
                        className={cn(
                            'flex h-10 items-center justify-center text-xs transition-colors',
                            isOver ? 'animate-pulse text-primary' : 'text-muted-foreground/50',
                        )}
                    >
                        {isOver ? 'Drop here' : 'Drop items here'}
                    </p>
                ) : (
                    <div className="flex flex-col gap-1">
                        {items.map((item) => (
                            <div
                                key={item.id}
                                className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 text-sm"
                            >
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-xs font-medium">{item.name}</p>
                                    {item.childCount > 0 && (
                                        <p className="text-[10px] text-muted-foreground">
                                            {item.childCount} widget{item.childCount !== 1 ? 's' : ''} inside
                                        </p>
                                    )}
                                </div>
                                <button
                                    type="button"
                                    onClick={() => onRemove(item.id)}
                                    aria-label={`Remove ${item.name}`}
                                    className="shrink-0 text-muted-foreground hover:text-destructive"
                                >
                                    <X className="size-3.5" />
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

// ── main component ────────────────────────────────────────────────────────────

/**
 * Region reconciliation step shown during import when the source JSON contains
 * region names that don't exist in the destination template.
 *
 * The user drags widgets/layouts from the source (left) into destination region
 * buckets (right). Items left on the source side are silently excluded from the
 * published payload — only placed items are sent to BC.
 *
 * This is intentionally self-contained with its own DndContext so it doesn't
 * interfere with the main widget editor's drag state.
 */
export function RegionReconciliationStep({
    sourceRegions,
    destRegionNames,
    onApply,
    onCancel,
}: Props) {
    const allItems = flattenSourceItems(sourceRegions);

    // Map of destRegionName → placed SourceItems.
    const [placements, setPlacements] = useState<Record<string, SourceItem[]>>(() =>
        Object.fromEntries(destRegionNames.map((name) => [name, []])),
    );

    // Track which source items have been placed (to hide them from the source panel).
    const [placedIds, setPlacedIds] = useState<Set<string>>(new Set());

    // Active drag item — used to render the DragOverlay ghost.
    const [activeItem, setActiveItem] = useState<SourceItem | null>(null);

    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    );

    const unplacedItems = allItems.filter((item) => !placedIds.has(item.id));
    const placedCount = placedIds.size;
    const totalCount = allItems.length;

    function handleDragStart(event: DragStartEvent) {
        const item = allItems.find((i) => i.id === event.active.id);
        setActiveItem(item ?? null);
    }

    function handleDragEnd(event: DragEndEvent) {
        setActiveItem(null);
        const { active, over } = event;
        if (!over) return;

        // over.id is "dest:<regionName>" for destination buckets.
        const overId = String(over.id);
        if (!overId.startsWith('dest:')) return;
        const destRegion = overId.slice('dest:'.length);

        const item = allItems.find((i) => i.id === active.id);
        if (!item || placedIds.has(item.id)) return;

        setPlacements((prev) => ({
            ...prev,
            [destRegion]: [...(prev[destRegion] ?? []), item],
        }));
        setPlacedIds((prev) => new Set(prev).add(item.id));
    }

    function handleRemove(destRegion: string, itemId: string) {
        setPlacements((prev) => ({
            ...prev,
            [destRegion]: prev[destRegion].filter((i) => i.id !== itemId),
        }));
        setPlacedIds((prev) => {
            const next = new Set(prev);
            next.delete(itemId);
            return next;
        });
    }

    function handleApply() {
        onApply(buildFinalRegions(destRegionNames, placements));
    }

    return (
        <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
            <div className="flex flex-col gap-3">
                {/* Explanation banner */}
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 dark:border-amber-800/40 dark:bg-amber-900/20">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <p className="text-xs text-amber-800 dark:text-amber-300">
                        The imported layout has regions that don't match this template.
                        Drag items from the source into the destination regions on the right.
                        Unplaced items will be excluded from the import.
                    </p>
                </div>

                {/* Two-column drag area */}
                <div className="grid grid-cols-[2fr_3fr] gap-4">
                    {/* Left — source items */}
                    <div className="flex flex-col gap-1.5">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Source ({placedCount}/{totalCount} placed)
                        </p>
                        <div className="flex flex-col gap-1.5">
                            {unplacedItems.length === 0 ? (
                                <p className="flex h-10 items-center justify-center text-xs text-muted-foreground/50">
                                    All items placed
                                </p>
                            ) : (
                                unplacedItems.map((item) => (
                                    <DraggableItem key={item.id} item={item} />
                                ))
                            )}
                        </div>
                    </div>

                    {/* Right — destination region buckets */}
                    <div className="flex flex-col gap-3">
                        {destRegionNames.map((name) => (
                            <DestRegionBucket
                                key={name}
                                regionName={name}
                                items={placements[name] ?? []}
                                onRemove={(itemId) => handleRemove(name, itemId)}
                            />
                        ))}
                    </div>
                </div>

                {/* Actions */}
                <div className="flex gap-2">
                    <Button variant="outline" onClick={onCancel} className="flex-1">
                        Cancel
                    </Button>
                    <Button onClick={handleApply} className="flex-1">
                        <Check className="size-4" />
                        Import
                    </Button>
                </div>
            </div>

            {/* Ghost card that follows the pointer */}
            <DragOverlay dropAnimation={null}>
                {activeItem ? <DragGhostCard item={activeItem} /> : null}
            </DragOverlay>
        </DndContext>
    );
}
