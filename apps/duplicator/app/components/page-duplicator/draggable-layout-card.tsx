'use client';

import { useDraggable } from '@dnd-kit/core';
import { LayoutCard } from './layout-card';
import { DraggableWidgetCard } from './draggable-widget-card';
import { buildSourceStagingId } from '@/lib/services/destination-draft';
import type { LayoutNode, WidgetNode } from '@/types';
import type { DragLayoutData } from '@/types';
import { toSrcId } from '@/types';
import { cn } from '@/lib/utils';

interface Props {
    stagingId: string;          // id for the layout itself (region::childIdx)
    layout: LayoutNode;
    sourceRegionName: string;
    childIdx: number;
    layoutChecked?: boolean;
    onLayoutCheckedChange?: (checked: boolean) => void;
    checkedStagingIds: Set<string>;
    onWidgetCheckedChange: (stagingId: string, widget: WidgetNode, regionName: string, checked: boolean) => void;
}

/**
 * Source-side draggable wrapper for whole layouts. Nested widgets remain independently
 * draggable/selectable through the `renderWidget` override.
 */
export function DraggableLayoutCard({
    stagingId,
    layout,
    sourceRegionName,
    childIdx,
    layoutChecked,
    onLayoutCheckedChange,
    checkedStagingIds,
    onWidgetCheckedChange,
}: Props) {
    const data: DragLayoutData = { type: 'source-layout', layout, sourceRegionName, stagingId };

    // Use "src::" prefix so dnd-kit ids never collide with destination draft item ids.
    const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
        id: toSrcId(stagingId),
        data,
    });

    // Keep the layout in place as a ghost while DragOverlay renders the floating clone.
    const style = { opacity: isDragging ? 0.35 : 1 };

    return (
        // ARIA attributes on the container; drag handle receives only listeners.
        <div
            ref={setNodeRef}
            style={style}
            {...attributes}
            className={cn(
                'rounded-md transition-[transform,box-shadow,opacity] duration-150',
                isDragging && 'scale-[0.98] shadow-md',
            )}
        >
            <LayoutCard
                layout={layout}
                layoutChecked={layoutChecked}
                onLayoutCheckedChange={onLayoutCheckedChange}
                dragListeners={listeners}
                renderWidget={(widget: WidgetNode, dzIdx: number, wIdx: number) => {
                    const wStagingId = buildSourceStagingId(sourceRegionName, childIdx, dzIdx, wIdx);
                    return (
                        <DraggableWidgetCard
                            key={wStagingId}
                            stagingId={wStagingId}
                            widget={widget}
                            sourceRegionName={sourceRegionName}
                            checked={checkedStagingIds.has(wStagingId)}
                            onCheckedChange={(c) =>
                                onWidgetCheckedChange(wStagingId, widget, sourceRegionName, c)
                            }
                        />
                    );
                }}
            />
        </div>
    );
}
