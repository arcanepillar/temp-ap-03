'use client';

import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { WidgetCard } from './widget-card';
import { LayoutCard } from './layout-card';
import type { Region, LayoutNode, WidgetNode } from '@/types';

export interface WidgetIdxPath {
    childIdx: number;
    dropzoneIdx?: number;
    widgetIdx?: number;
}

interface Props {
    region: Region;
    showCheckbox?: boolean;
    showDragHandle?: boolean;
    checkedWidgets?: Set<string>;
    onWidgetCheckedChange?: (widgetUuid: string, checked: boolean) => void;
    // Pro: optional render-prop that replaces the default WidgetCard
    renderWidget?: (widget: WidgetNode, idxPath: WidgetIdxPath) => React.ReactNode;
    // Pro: optional render-prop that replaces the default LayoutCard (whole-layout drag/check)
    renderLayout?: (layout: LayoutNode, childIdx: number) => React.ReactNode;
}

/**
 * Collapsible region shell that can render either the default preview cards or the
 * Pro drag/drop variants supplied by the caller.
 */
export function RegionCard({
    region,
    showCheckbox,
    showDragHandle,
    checkedWidgets,
    onWidgetCheckedChange,
    renderWidget,
    renderLayout,
}: Props) {
    const [isOpen, setIsOpen] = useState(true);

    return (
        <div className="rounded-lg border border-border bg-card">
            <button
                type="button"
                onClick={() => setIsOpen((v) => !v)}
                className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-semibold transition-colors hover:bg-muted/50"
            >
                {isOpen ? (
                    <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                ) : (
                    <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                )}
                <span className="font-mono text-xs">{region.name}</span>
                <span className="ml-auto text-xs text-muted-foreground">
                    {region.children.length} item{region.children.length !== 1 ? 's' : ''}
                </span>
            </button>

            {isOpen && (
                <div className="flex flex-col gap-2 border-t border-border/60 p-2">
                    {region.children.length === 0 ? (
                        <p className="py-3 text-center text-xs text-muted-foreground">No content</p>
                    ) : (
                        region.children.map((child, childIdx) =>
                            child.type === 'layout' ? (
                                renderLayout ? (
                                    <div key={childIdx}>
                                        {renderLayout(child, childIdx)}
                                    </div>
                                ) : (
                                    <LayoutCard
                                        key={childIdx}
                                        layout={child}
                                        showCheckbox={showCheckbox}
                                        showDragHandle={showDragHandle}
                                        checkedWidgets={checkedWidgets}
                                        onWidgetCheckedChange={onWidgetCheckedChange}
                                        renderWidget={renderWidget
                                            ? (w, dzIdx, wIdx) =>
                                                renderWidget(w, { childIdx, dropzoneIdx: dzIdx, widgetIdx: wIdx })
                                            : undefined
                                        }
                                    />
                                )
                            ) : renderWidget ? (
                                renderWidget(child, { childIdx })
                            ) : (
                                <WidgetCard
                                    key={childIdx}
                                    widget={child}
                                    showCheckbox={showCheckbox}
                                    showDragHandle={showDragHandle}
                                    checked={checkedWidgets?.has(child.widget_template_uuid)}
                                    onCheckedChange={(c) => onWidgetCheckedChange?.(child.widget_template_uuid, c)}
                                />
                            )
                        )
                    )}
                </div>
            )}
        </div>
    );
}
