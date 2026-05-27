'use client';

import { type SyntheticEvent } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Copy, GripVertical, MoveRight, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
} from '@/components/ui/select';
import type { DraftWidget } from '@/types';
import { cn } from '@/lib/utils';

interface Props {
    widgetItem: DraftWidget;
    onRemove: (draftId: string) => void;
    onDuplicate: (draftId: string) => void;
    onChangeRegion?: (draftId: string, newRegionName: string) => void;
    allRegionNames?: string[];
    sortableType: 'draft-region-widget' | 'draft-layout-widget';
    regionName: string;
    layoutDraftId?: string;
    dropzoneId?: string;
    compact?: boolean;
}

/**
 * Destination-side sortable widget row used both at the region root and inside layout
 * dropzones. Its dnd metadata describes the current nesting level to the parent editor.
 */
export function SortableWidgetCard({
    widgetItem,
    onRemove,
    onDuplicate,
    onChangeRegion,
    allRegionNames = [],
    sortableType,
    regionName,
    layoutDraftId,
    dropzoneId,
    compact,
}: Props) {
    const stopAction = (event: SyntheticEvent) => {
        event.preventDefault();
        event.stopPropagation();
    };
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
        useSortable({
            id: widgetItem.draftId,
            data: {
                type: sortableType,
                regionName,
                layoutDraftId,
                dropzoneId,
                draftId: widgetItem.draftId,
            },
        });

    // Apply the dnd transform here because this is the actual sortable element, not a source ghost.
    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
    };

    return (
        <div
            ref={setNodeRef}
            style={style}
            className={cn(
                'overflow-hidden rounded-md border border-border bg-background text-sm transition-[transform,box-shadow,border-color,background-color,opacity] duration-150',
                isDragging && 'z-10 border-primary/50 bg-primary/5 shadow-lg',
            )}
        >
            <div className={cn('group flex items-center gap-2 px-3 py-2', compact && 'px-2.5 py-2')}>
                <button
                    {...attributes}
                    {...listeners}
                    className={cn(
                        'touch-none text-muted-foreground/40 transition-colors hover:text-muted-foreground',
                        isDragging ? 'cursor-grabbing text-primary' : 'cursor-grab',
                    )}
                    aria-label="Reorder"
                >
                    <GripVertical className="size-4" />
                </button>

                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                        <p className="truncate font-medium">{widgetItem.widget.name || 'Widget'}</p>
                        {!widgetItem.isNew && (
                            <Badge variant="outline" className="shrink-0 px-1 py-0 text-[9px] leading-tight">
                                existing
                            </Badge>
                        )}
                    </div>
                    {widgetItem.widget.description && !compact && (
                        <p className="truncate text-xs text-muted-foreground">
                            {widgetItem.widget.description}
                        </p>
                    )}
                    {widgetItem.isNew && widgetItem.sourceRegionName && (
                        <p className="truncate text-xs text-muted-foreground">
                            from <span className="font-mono">{widgetItem.sourceRegionName}</span>
                        </p>
                    )}
                </div>
                {onChangeRegion && allRegionNames.length > 1 && (
                    <Select
                        value=""
                        onValueChange={(newRegion) => {
                            if (newRegion) onChangeRegion(widgetItem.draftId, newRegion);
                        }}
                    >
                        {/* SelectTrigger styled directly — avoid asChild+Slot.Root which
                            calls React.Children.only and crashes with multiple child nodes. */}
                        <SelectTrigger
                            onPointerDown={stopAction}
                            onClick={stopAction}
                            aria-label="Move to region"
                            className="size-7 rounded-[min(var(--radius-md),12px)] border-0 bg-transparent p-0 shadow-none hover:bg-muted focus:ring-0 focus-visible:border-ring focus-visible:ring-3 [&>svg[data-slot]]:hidden"
                        >
                            <MoveRight className="size-3.5 shrink-0" />
                        </SelectTrigger>
                        <SelectContent>
                            {allRegionNames
                                .filter((r) => r !== regionName)
                                .map((r) => (
                                    <SelectItem key={r} value={r}>
                                        {r}
                                    </SelectItem>
                                ))}
                        </SelectContent>
                    </Select>
                )}
                <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onPointerDown={stopAction}
                    onClick={(event) => {
                        stopAction(event);
                        onDuplicate(widgetItem.draftId);
                    }}
                    aria-label="Duplicate"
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
                        onRemove(widgetItem.draftId);
                    }}
                    aria-label="Remove"
                >
                    <X />
                </Button>
            </div>
        </div>
    );
}
