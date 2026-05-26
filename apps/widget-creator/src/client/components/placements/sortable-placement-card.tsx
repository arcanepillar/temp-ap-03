'use client';

import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import { PlacementCard } from './placement-card';
import type { PlacementRow } from '@/hooks/use-placements';

interface Channel {
    id: number;
    name: string;
}

interface Props {
    placement: PlacementRow;
    channels?: Channel[];
    storeHash?: string;
    onUpdate: (id: number, data: { label?: string | null; sortOrder?: number; overrideJson?: object | null }) => Promise<unknown>;
    onDelete: (id: number) => Promise<void>;
    onCopy: (id: number, targetChannelId: number) => Promise<unknown>;
}

/**
 * Wraps `PlacementCard` with dnd-kit sortable behaviour so placements can be reordered
 * within a region via drag-and-drop. The drag handle is rendered as a separate focusable
 * element alongside the card to avoid conflicts with the card's own click targets
 * (edit/delete buttons must still be clickable without triggering a drag).
 */
export function SortablePlacementCard({ placement, ...rest }: Props) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
        id: placement.id,
    });

    const style: React.CSSProperties = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
    };

    return (
        <div ref={setNodeRef} style={style} className="flex items-stretch gap-1">
            {/* Drag handle — separate from the card so card buttons still receive clicks */}
            <button
                {...attributes}
                {...listeners}
                className="flex items-center px-1 text-muted-foreground/50 hover:text-muted-foreground cursor-grab active:cursor-grabbing"
                aria-label="Drag to reorder"
                title="Drag to reorder"
                tabIndex={-1}
            >
                <GripVertical className="size-4" />
            </button>
            <div className="flex-1 min-w-0">
                <PlacementCard placement={placement} {...rest} />
            </div>
        </div>
    );
}
