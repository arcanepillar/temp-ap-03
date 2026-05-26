'use client';

import { useDraggable } from '@dnd-kit/core';
import { WidgetCard } from './widget-card';
import type { WidgetNode } from '@/types';
import type { DragWidgetData } from '@/types';
import { toSrcId } from '@/types';
import { cn } from '@/lib/utils';

interface Props {
    stagingId: string;
    widget: WidgetNode;
    sourceRegionName: string;
    checked?: boolean;
    onCheckedChange?: (checked: boolean) => void;
}

/**
 * Source-side draggable wrapper for a widget. The underlying card remains mounted in
 * place while the DragOverlay renders the floating clone.
 */
export function DraggableWidgetCard({
    stagingId,
    widget,
    sourceRegionName,
    checked,
    onCheckedChange,
}: Props) {
    const data: DragWidgetData = { type: 'source-widget', widget, sourceRegionName, stagingId };

    // Use "src::" prefix so dnd-kit ids never collide with destination draft item ids.
    const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
        id: toSrcId(stagingId),
        data,
    });

    // Do not apply the CSS transform here. DragOverlay owns the moving element, and the
    // reduced opacity keeps the source row visible as a ghost placeholder.
    const style = {
        opacity: isDragging ? 0.35 : 1,
    };

    return (
        <div
            ref={setNodeRef}
            style={style}
            {...attributes}
            className={cn(
                'rounded-md transition-[transform,box-shadow,opacity] duration-150',
                isDragging && 'scale-[0.98] shadow-md',
            )}
        >
            <WidgetCard
                widget={widget}
                showCheckbox
                showDragHandle
                checked={checked}
                onCheckedChange={onCheckedChange}
                dragListeners={listeners}
            />
        </div>
    );
}
