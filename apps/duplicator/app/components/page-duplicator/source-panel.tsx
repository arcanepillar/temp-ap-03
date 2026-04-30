'use client';

import { ArrowRight } from 'lucide-react';
import { TemplateSelector } from './template-selector';
import { EntitySelector } from './entity-selector';
import { RegionTree } from './region-tree';
import { DraggableWidgetCard } from './draggable-widget-card';
import { DraggableLayoutCard } from './draggable-layout-card';
import { RegionCard } from './region-card';
import { GlobalRegionBadge } from './global-region-badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { usePageSnapshot } from '@/hooks/use-page-snapshot';
import { buildSourceStagingId } from '@/lib/services/destination-draft';
import type { LayoutNode, WidgetNode } from '@/types';

interface Props {
    channelId: number;
    templateFile: string | null;
    entityId: string | null;
    onTemplateChange: (t: string) => void;
    onEntityChange: (id: string | null) => void;
    isPro?: boolean;
    /** When false, hides the widget browsing area — used on the Duplicate tab. */
    showWidgets?: boolean;
    checkedStagingIds: Set<string>;
    onCheckedChange: (stagingId: string, widget: WidgetNode, regionName: string, checked: boolean) => void;
    onLayoutCheckedChange: (stagingId: string, layout: LayoutNode, regionName: string, checked: boolean) => void;
    showCopyAllButtons?: boolean;
    copyAllDisabled?: boolean;
    onCopyAll?: () => void;
}

/**
 * Source-side selector and snapshot browser. In Pro it becomes the staging surface for
 * draft insertion; lower tiers render the same content read-only.
 */
export function SourcePanel({
    channelId, templateFile, entityId,
    onTemplateChange, onEntityChange,
    isPro, showWidgets = true, checkedStagingIds, onCheckedChange, onLayoutCheckedChange,
    showCopyAllButtons = false,
    copyAllDisabled = false,
    onCopyAll,
}: Props) {
    const { data: snapshot, isLoading } = usePageSnapshot(
        channelId,
        showWidgets ? templateFile : null,
        entityId,
    );

    const renderCopyAllButton = () => (
        <div className="px-4 py-3">
            <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full"
                onClick={onCopyAll}
                disabled={copyAllDisabled}
            >
                <ArrowRight />
                Copy All
            </Button>
        </div>
    );

    return (
        /*
          h-full so we fill the flex cell in PageDuplicator.
          overflow-hidden on this container, overflow-y-auto on the scroll region.
        */
        <div className="flex h-full flex-col overflow-hidden">

            {/* ── Controls ── */}
            <div className="shrink-0 border-b border-border bg-muted/30 px-4 py-3">
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                    Source
                </p>
                <div className="flex flex-col gap-2">
                    <TemplateSelector
                        id="source-template-select"
                        value={templateFile}
                        onChange={(t) => { onTemplateChange(t); onEntityChange(null); }}
                    />
                    <EntitySelector
                        templateFile={templateFile}
                        channelId={channelId}
                        value={entityId}
                        onChange={onEntityChange}
                        label="Page"
                    />
                </div>
            </div>

            {showCopyAllButtons && (
                <div className="shrink-0 border-b border-border bg-background">
                    {renderCopyAllButton()}
                </div>
            )}

            {/* ── Scrollable content ── */}
            {showWidgets && <div className="min-h-0 flex-1 overflow-y-auto p-4">

                {/* Free / Starter: read-only tree */}
                {!isPro && (
                        <RegionTree
                            snapshot={snapshot}
                            isLoading={isLoading}
                            emptyMessage="Select a template and page to preview its content."
                        />
                )}

                {/* Pro: draggable + checkable */}
                {isPro && isLoading && (
                    <div className="flex flex-col gap-2">
                        <Skeleton className="h-10 w-full rounded-lg" />
                        <Skeleton className="h-24 w-full rounded-lg" />
                        <Skeleton className="h-16 w-full rounded-lg" />
                    </div>
                )}

                {isPro && !isLoading && !snapshot && (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                        Select a template and page to preview its content.
                    </p>
                )}

                {isPro && !isLoading && snapshot && (
                    <div className="flex flex-col gap-2">
                        {/* Staging ids are precomputed here so dragging and checkbox toggles refer
                            to the same source entity regardless of how it is inserted into the draft. */}
                        {snapshot.regions.map((region) => (
                            <RegionCard
                                key={region.name}
                                region={region}
                                renderLayout={(layout, childIdx) => {
                                    const stagingId = buildSourceStagingId(region.name, childIdx);
                                    return (
                                        <DraggableLayoutCard
                                            key={stagingId}
                                            stagingId={stagingId}
                                            layout={layout}
                                            sourceRegionName={region.name}
                                            childIdx={childIdx}
                                            layoutChecked={checkedStagingIds.has(stagingId)}
                                            onLayoutCheckedChange={(c) =>
                                                onLayoutCheckedChange(stagingId, layout, region.name, c)
                                            }
                                            checkedStagingIds={checkedStagingIds}
                                            onWidgetCheckedChange={onCheckedChange}
                                        />
                                    );
                                }}
                                renderWidget={(widget, idxPath) => {
                                    const stagingId = buildSourceStagingId(
                                        region.name,
                                        idxPath.childIdx,
                                        idxPath.dropzoneIdx,
                                        idxPath.widgetIdx,
                                    );
                                    return (
                                        <DraggableWidgetCard
                                            key={stagingId}
                                            stagingId={stagingId}
                                            widget={widget}
                                            sourceRegionName={region.name}
                                            checked={checkedStagingIds.has(stagingId)}
                                            onCheckedChange={(c) =>
                                                onCheckedChange(stagingId, widget, region.name, c)
                                            }
                                        />
                                    );
                                }}
                            />
                        ))}
                        {snapshot.globalRegions.length > 0 && (
                            <div className="flex flex-col gap-1.5 pt-1">
                                {snapshot.globalRegions.map((name) => (
                                    <GlobalRegionBadge key={name} name={name} />
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>}

            {showWidgets && showCopyAllButtons && (
                <div className="shrink-0 border-t border-border bg-background">
                    {renderCopyAllButton()}
                </div>
            )}

        </div>
    );
}
