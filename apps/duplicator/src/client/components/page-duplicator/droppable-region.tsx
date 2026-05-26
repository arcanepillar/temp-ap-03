'use client';

import { useDndContext, useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { SortableLayoutCard } from './sortable-layout-card';
import { SortableWidgetCard } from './sortable-widget-card';
import { isDraftLayout, toDestId } from '@/types';
import type { DraftRegionItem } from '@/types';
import { cn } from '@/lib/utils';

interface Props {
    regionName: string;
    draftItems: DraftRegionItem[];
    onRemove: (draftId: string) => void;
    onDuplicate?: (draftId: string) => void;
    onChangeRegion?: (draftId: string, newRegionName: string) => void;
    allRegionNames?: string[];
    onChangeLayoutColumns: (layoutDraftId: string, nextCount: number) => void;
    onChangeColumnWidths?: (layoutDraftId: string, newWidths: number[]) => void;
}

/**
 * Destination-region drop target. It hosts both top-level sortable items and nested
 * layout cards while advertising the region metadata dnd-kit needs during drag end.
 */
export function DroppableRegion({
    regionName,
    draftItems,
    onRemove,
    onDuplicate,
    onChangeRegion,
    allRegionNames = [],
    onChangeLayoutColumns,
    onChangeColumnWidths,
}: Props) {
    const id = toDestId(regionName);
    const { active } = useDndContext();
    const { setNodeRef, isOver } = useDroppable({
        id,
        data: {
            type: 'draft-region',
            regionName,
        },
    });
    const isActiveDrag = active !== null;

    return (
        <div
            ref={setNodeRef}
            className={cn(
                'min-h-16 rounded-lg border-2 border-dashed p-2 transition-[transform,border-color,background-color,box-shadow] duration-150',
                isActiveDrag && 'border-primary/30 bg-primary/5 shadow-sm',
                isOver && 'scale-[1.01] border-primary bg-primary/10 shadow-md',
                !isActiveDrag && 'border-border/60 bg-muted/10',
            )}
        >
            <SortableContext
                items={draftItems.map((i) => i.draftId)}
                strategy={verticalListSortingStrategy}
            >
                {draftItems.length === 0 ? (
                    <p className={cn(
                        'flex h-12 items-center justify-center text-xs transition-colors',
                        isOver && 'animate-pulse text-primary',
                        !isOver && isActiveDrag && 'text-primary/70',
                        !isOver && !isActiveDrag && 'text-muted-foreground/50',
                    )}>
                        {isOver ? 'Drop here' : 'Drop widgets or layouts here'}
                    </p>
                ) : (
                    <div className="flex flex-col gap-1.5">
                        {draftItems.map((item) => (
                            isDraftLayout(item) ? (
                                <SortableLayoutCard
                                    key={item.draftId}
                                    layoutItem={item}
                                    regionName={regionName}
                                    onRemoveLayout={onRemove}
                                    onRemoveWidget={onRemove}
                                    onDuplicateLayout={onDuplicate ?? (() => {})}
                                    onDuplicateWidget={onDuplicate ?? (() => {})}
                                    onChangeColumnCount={onChangeLayoutColumns}
                                    onChangeColumnWidths={onChangeColumnWidths}
                                />
                            ) : (
                                <SortableWidgetCard
                                    key={item.draftId}
                                    widgetItem={item}
                                    onRemove={onRemove}
                                    onDuplicate={onDuplicate ?? (() => {})}
                                    onChangeRegion={onChangeRegion}
                                    allRegionNames={allRegionNames}
                                    sortableType="draft-region-widget"
                                    regionName={regionName}
                                />
                            )
                        ))}
                    </div>
                )}
            </SortableContext>
        </div>
    );
}
