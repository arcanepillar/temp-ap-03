'use client';
import { GripVertical } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import type { SyntheticListenerMap } from '@dnd-kit/core/dist/hooks/utilities';
import type { WidgetNode } from '@/types';
import { cn } from '@/lib/utils';

interface Props {
    widget: WidgetNode;
    showCheckbox?: boolean;
    showDragHandle?: boolean;
    checked?: boolean;
    onCheckedChange?: (checked: boolean) => void;
    // Passed from DraggableWidgetCard so only the handle starts the drag
    dragListeners?: SyntheticListenerMap;
}

/**
 * Shared widget row used across source staging and destination sorting. The card
 * stays interaction-agnostic; callers opt into checkboxes and drag handles.
 */
export function WidgetCard({
    widget,
    showCheckbox,
    showDragHandle,
    checked,
    onCheckedChange,
    dragListeners,
}: Props) {
    return (
        <div className="overflow-hidden rounded-md border border-border bg-background text-sm">
            <div className="group flex items-center gap-2 px-3 py-2 transition-[background-color,border-color,box-shadow] hover:bg-muted/50">
                {showDragHandle && (
                    <span
                        {...(dragListeners ?? {})}
                        className={cn(
                            'touch-none text-muted-foreground/40 transition-colors group-hover:text-muted-foreground',
                            dragListeners ? 'cursor-grab active:cursor-grabbing' : 'cursor-default',
                        )}
                    >
                        <GripVertical className="size-4 shrink-0" />
                    </span>
                )}
                {showCheckbox && (
                    <Checkbox
                        checked={checked}
                        onCheckedChange={onCheckedChange}
                        aria-label={`Select ${widget.name}`}
                    />
                )}
                <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{widget.name}</p>
                    {widget.description && (
                        <p className="truncate text-xs text-muted-foreground">{widget.description}</p>
                    )}
                </div>
            </div>
        </div>
    );
}
