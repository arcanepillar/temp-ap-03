'use client';

import { useDndContext, useDroppable } from '@dnd-kit/core';
import type { SyntheticEvent } from 'react';
import { useRef, useState } from 'react';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DraftLayout, toDraftDropzoneId } from '@/types';
import { SortableWidgetCard } from './sortable-widget-card';
import { cn } from '@/lib/utils';
import { Copy, GripVertical, Layers, Minus, Plus, X } from 'lucide-react';

interface LayoutDropzoneProps {
    layoutDraftId: string;
    regionName: string;
    dropzoneId: string;
    dropzoneLabel: string;
    widgets: DraftLayout['dropzones'][number]['widgets'];
    onRemoveWidget: (draftId: string) => void;
    onDuplicateWidget: (draftId: string) => void;
}

/**
 * Nested drop target inside a destination layout. Layouts only accept widgets here,
 * so the droppable metadata advertises the owning layout/dropzone pair.
 */
function LayoutDropzone({
    layoutDraftId,
    regionName,
    dropzoneId,
    dropzoneLabel,
    widgets,
    onRemoveWidget,
    onDuplicateWidget,
}: LayoutDropzoneProps) {
    const { active } = useDndContext();
    const { setNodeRef, isOver } = useDroppable({
        id: toDraftDropzoneId(dropzoneId),
        data: {
            type: 'draft-layout-dropzone',
            layoutDraftId,
            regionName,
            dropzoneId,
        },
    });

    return (
        <div
            ref={setNodeRef}
            className={cn(
                'flex min-h-28 flex-col gap-1.5 rounded border border-border/40 bg-background/70 p-1.5 transition-[transform,border-color,background-color,box-shadow] duration-150',
                active && 'border-primary/25 bg-primary/5 shadow-sm',
                isOver && 'scale-[1.01] border-primary bg-primary/10 shadow-md',
            )}
        >
            <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground/60">
                {dropzoneLabel}
            </p>
            <SortableContext
                items={widgets.map((widget) => widget.draftId)}
                strategy={verticalListSortingStrategy}
            >
                {widgets.length === 0 ? (
                    <p className={cn(
                        'flex min-h-16 flex-1 items-center justify-center text-center text-xs transition-colors',
                        isOver ? 'text-primary' : 'text-muted-foreground/40',
                    )}>
                        {isOver ? 'Drop widget here' : 'Drop widget here'}
                    </p>
                ) : (
                    <div className="flex flex-col gap-1.5">
                        {widgets.map((widget) => (
                            <SortableWidgetCard
                                key={widget.draftId}
                                widgetItem={widget}
                                onRemove={onRemoveWidget}
                                onDuplicate={onDuplicateWidget}
                                sortableType="draft-layout-widget"
                                regionName={regionName}
                                layoutDraftId={layoutDraftId}
                                dropzoneId={dropzoneId}
                                compact
                            />
                        ))}
                    </div>
                )}
            </SortableContext>
        </div>
    );
}

interface Props {
    layoutItem: DraftLayout;
    regionName: string;
    onRemoveLayout: (draftId: string) => void;
    onRemoveWidget: (draftId: string) => void;
    onDuplicateLayout: (draftId: string) => void;
    onDuplicateWidget: (draftId: string) => void;
    onChangeColumnCount: (layoutDraftId: string, nextCount: number) => void;
    onChangeColumnWidths?: (layoutDraftId: string, newWidths: number[]) => void;
}

/** Returns equal 12-unit widths for a given column count. */
function equalWidths(count: number): number[] {
    const base = Math.floor(12 / count);
    const rem = 12 - base * count;
    return Array.from({ length: count }, (_, i) => base + (i < rem ? 1 : 0));
}

/**
 * Destination-side sortable layout card with client-only column controls and
 * a drag-to-resize handle between adjacent columns.
 */
export function SortableLayoutCard({
    layoutItem,
    regionName,
    onRemoveLayout,
    onRemoveWidget,
    onDuplicateLayout,
    onDuplicateWidget,
    onChangeColumnCount,
    onChangeColumnWidths,
}: Props) {
    const stopAction = (event: SyntheticEvent) => {
        event.preventDefault();
        event.stopPropagation();
    };
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
        useSortable({
            id: layoutItem.draftId,
            data: {
                type: 'draft-layout-item',
                regionName,
                draftId: layoutItem.draftId,
            },
        });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
    };

    const columnCount = layoutItem.dropzones.length || 1;

    // Per-column widths: use stored value or fall back to equal distribution.
    const activeWidths =
        layoutItem.columnWidths?.length === columnCount
            ? layoutItem.columnWidths
            : equalWidths(columnCount);

    // ── Column resize drag logic ───────────────────────────────────────────────
    const gridRef = useRef<HTMLDivElement>(null);
    const dragState = useRef<{
        colIdx: number;
        startX: number;
        startWidths: number[];
    } | null>(null);
    // Local copy shown while dragging; committed to parent on pointerup.
    const [localWidths, setLocalWidths] = useState<number[] | null>(null);
    const displayWidths = localWidths ?? activeWidths;

    const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>, colIdx: number) => {
        e.preventDefault();
        e.stopPropagation();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        dragState.current = { colIdx, startX: e.clientX, startWidths: [...activeWidths] };
    };

    const handleResizePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!dragState.current || !gridRef.current) return;
        const { colIdx, startX, startWidths } = dragState.current;
        const containerWidth = gridRef.current.offsetWidth;
        if (containerWidth === 0) return;

        const pixelsPerUnit = containerWidth / 12;
        const deltaUnits = Math.round((e.clientX - startX) / pixelsPerUnit);
        if (deltaUnits === 0) return;

        const left = startWidths[colIdx];
        const right = startWidths[colIdx + 1];
        const pool = left + right;
        const newLeft = Math.max(1, Math.min(pool - 1, left + deltaUnits));
        const newRight = pool - newLeft;

        const next = [...startWidths];
        next[colIdx] = newLeft;
        next[colIdx + 1] = newRight;
        setLocalWidths(next);
    };

    const handleResizePointerUp = () => {
        if (localWidths && onChangeColumnWidths) {
            onChangeColumnWidths(layoutItem.draftId, localWidths);
        }
        dragState.current = null;
        setLocalWidths(null);
    };

    return (
        <div
            ref={setNodeRef}
            style={style}
            className={cn(
                'rounded-md border border-border/60 bg-muted/20 p-2 transition-[transform,box-shadow,border-color,background-color,opacity] duration-150',
                isDragging && 'z-10 border-primary/50 bg-primary/5 shadow-lg',
            )}
        >
            <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <button
                    {...attributes}
                    {...listeners}
                    className={cn(
                        'touch-none text-muted-foreground/40 transition-colors hover:text-muted-foreground',
                        isDragging ? 'cursor-grabbing text-primary' : 'cursor-grab',
                    )}
                    aria-label="Drag layout"
                >
                    <GripVertical className="size-3.5 shrink-0" />
                </button>
                <Layers className="size-3" />
                <span className="truncate">{layoutItem.name || 'Layout'}</span>
                {!layoutItem.isNew && (
                    <Badge variant="outline" className="px-1 py-0 text-[9px] leading-tight">
                        existing
                    </Badge>
                )}
                {layoutItem.isNew && layoutItem.sourceRegionName && (
                    <span className="text-[11px] text-muted-foreground/80">
                        from <span className="font-mono">{layoutItem.sourceRegionName}</span>
                    </span>
                )}
                <div className="ml-auto flex items-center gap-1">
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onPointerDown={stopAction}
                        onClick={(event) => {
                            stopAction(event);
                            onChangeColumnCount(layoutItem.draftId, columnCount - 1);
                        }}
                        disabled={columnCount <= 1}
                        aria-label="Decrease columns"
                    >
                        <Minus />
                    </Button>
                    <span className="min-w-12 text-center text-[11px] opacity-70">
                        {columnCount} col
                    </span>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onPointerDown={stopAction}
                        onClick={(event) => {
                            stopAction(event);
                            onChangeColumnCount(layoutItem.draftId, columnCount + 1);
                        }}
                        disabled={columnCount >= 6}
                        aria-label="Increase columns"
                    >
                        <Plus />
                    </Button>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onPointerDown={stopAction}
                        onClick={(event) => {
                            stopAction(event);
                            onDuplicateLayout(layoutItem.draftId);
                        }}
                        aria-label="Duplicate layout"
                    >
                        <Copy />
                    </Button>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onPointerDown={stopAction}
                        onClick={(event) => {
                            stopAction(event);
                            onRemoveLayout(layoutItem.draftId);
                        }}
                        aria-label="Remove layout"
                    >
                        <X />
                    </Button>
                </div>
            </div>

            {/* Grid uses fr units derived from 12-unit column widths.
                Resize handles are absolutely-positioned between each pair of columns. */}
            <div
                ref={gridRef}
                className="relative grid"
                style={{ gridTemplateColumns: displayWidths.map((w) => `${w}fr`).join(' '), gap: '8px' }}
            >
                {layoutItem.dropzones.map((dropzone, index) => (
                    <LayoutDropzone
                        key={dropzone.dropzoneId}
                        layoutDraftId={layoutItem.draftId}
                        regionName={regionName}
                        dropzoneId={dropzone.dropzoneId}
                        dropzoneLabel={`Col ${index + 1} (${displayWidths[index] ?? 0}/12)`}
                        widgets={dropzone.widgets}
                        onRemoveWidget={onRemoveWidget}
                        onDuplicateWidget={onDuplicateWidget}
                    />
                ))}

                {/* Resize handles — one between each adjacent pair of columns */}
                {onChangeColumnWidths && displayWidths.slice(0, -1).map((_, colIdx) => {
                    // Position the handle at the boundary between col colIdx and colIdx+1.
                    // We calculate the left offset as the fraction of the total width up to that boundary.
                    const totalUnits = displayWidths.reduce((s, w) => s + w, 0);
                    const leftFraction = displayWidths.slice(0, colIdx + 1).reduce((s, w) => s + w, 0) / totalUnits;
                    return (
                        <div
                            key={colIdx}
                            onPointerDown={(e) => handleResizePointerDown(e, colIdx)}
                            onPointerMove={handleResizePointerMove}
                            onPointerUp={handleResizePointerUp}
                            style={{ left: `calc(${(leftFraction * 100).toFixed(4)}% - 6px)` }}
                            className={cn(
                                'absolute inset-y-0 z-10 flex w-3 cursor-col-resize items-center justify-center',
                                'group touch-none select-none',
                            )}
                            aria-label={`Resize between column ${colIdx + 1} and ${colIdx + 2}`}
                        >
                            <div className={cn(
                                'h-full w-0.5 rounded-full transition-colors',
                                'bg-border group-hover:bg-primary/60',
                                localWidths ? 'bg-primary/60' : '',
                            )} />
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
