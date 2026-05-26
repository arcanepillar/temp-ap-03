'use client';

import React from 'react';
import { Layers, GripVertical } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { WidgetCard } from './widget-card';
import type { SyntheticListenerMap } from '@dnd-kit/core/dist/hooks/utilities';
import type { LayoutNode, WidgetNode } from '@/types';
import { cn } from '@/lib/utils';

interface Props {
    layout: LayoutNode;
    showCheckbox?: boolean;
    showDragHandle?: boolean;
    checkedWidgets?: Set<string>;
    onWidgetCheckedChange?: (widgetUuid: string, checked: boolean) => void;
    renderWidget?: (widget: WidgetNode, dropzoneIdx: number, widgetIdx: number) => React.ReactNode;
    // Layout-level selection and drag (Pro source panel)
    layoutChecked?: boolean;
    onLayoutCheckedChange?: (checked: boolean) => void;
    dragListeners?: SyntheticListenerMap;
}

/**
 * Shared layout renderer for both the read-only preview tree and the source-side
 * staging cards. It exposes render hooks so callers can swap in draggable widgets
 * without duplicating the layout chrome.
 */
export function LayoutCard({
    layout,
    showCheckbox,
    showDragHandle,
    checkedWidgets,
    onWidgetCheckedChange,
    renderWidget,
    layoutChecked,
    onLayoutCheckedChange,
    dragListeners,
}: Props) {
    const cols = layout.dropzones.length || 1;
    const hasLayoutControls = onLayoutCheckedChange !== undefined || dragListeners !== undefined;

    return (
        <div className="rounded-md border border-border/60 bg-muted/20 p-2 transition-[border-color,box-shadow,background-color]">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                {/* Layout-level drag handle */}
                {dragListeners && (
                    <button
                        {...dragListeners}
                        className={cn(
                            'touch-none text-muted-foreground/40 transition-colors hover:text-muted-foreground',
                            'cursor-grab active:cursor-grabbing',
                        )}
                        aria-label="Drag layout"
                    >
                        <GripVertical className="size-3.5 shrink-0" />
                    </button>
                )}
                {/* Layout-level checkbox */}
                {hasLayoutControls && onLayoutCheckedChange && (
                    <Checkbox
                        checked={layoutChecked}
                        onCheckedChange={onLayoutCheckedChange}
                        aria-label={`Select layout ${layout.name || 'Layout'}`}
                    />
                )}
                <Layers className="size-3" />
                {layout.name || 'Layout'}
                <span className="ml-auto opacity-60">{cols}-col</span>
            </div>

            <div
                className="grid gap-2"
                style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
            >
                {layout.dropzones.map((dz, dzIdx) => (
                    <div key={dzIdx} className="flex flex-col gap-1.5 rounded border border-border/40 bg-background/60 p-1.5">
                        <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground/60">
                            Col {dzIdx + 1}
                        </p>
                        {dz.widgets.length === 0 ? (
                            <p className="py-2 text-center text-xs text-muted-foreground/40">Empty</p>
                        ) : (
                            dz.widgets.map((widget, wIdx) =>
                                renderWidget ? (
                                    <React.Fragment key={`${widget.widget_template_uuid}-${wIdx}`}>
                                        {renderWidget(widget, dzIdx, wIdx)}
                                    </React.Fragment>
                                ) : (
                                    <WidgetCard
                                        key={`${widget.widget_template_uuid}-${wIdx}`}
                                        widget={widget}
                                        showCheckbox={showCheckbox}
                                        showDragHandle={showDragHandle}
                                        checked={checkedWidgets?.has(widget.widget_template_uuid)}
                                        onCheckedChange={(c) => onWidgetCheckedChange?.(widget.widget_template_uuid, c)}
                                    />
                                )
                            )
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
}
