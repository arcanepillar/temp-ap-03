'use client';

import { useCallback, useState, useMemo } from 'react';
import {
    DndContext,
    DragOverlay,
    pointerWithin,
    rectIntersection,
    type CollisionDetection,
} from '@dnd-kit/core';
import { useSWRConfig } from 'swr';
import { Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { DroppableRegion } from './droppable-region';
import { EntitySelector } from './entity-selector';
import { LayoutCard } from './layout-card';
import { PanelErrorBoundary } from './panel-error-boundary';
import { TemplateSelector } from './template-selector';
import { WidgetCard } from './widget-card';
import { buildPageSnapshotKey, usePageSnapshot } from '@/hooks/use-page-snapshot';
import { useDuplicate } from '@/hooks/use-duplicate';
import { useDragDrop } from '@/hooks/use-drag-drop';
import {
    countDraftEntries,
    createDraftRegionItem,
    duplicateDraftEntity,
    removeDraftEntity,
    updateLayoutColumnCount,
    updateLayoutColumnWidths,
} from '@/lib/services/destination-draft';
import { buildFinalRegionsFromDraft } from '@/lib/services/duplication';
import { TEMPLATE_CONFIG } from '@/types';
import type { DraftRegion, PlanInfo } from '@/types';

// Pure collision strategy: prefer pointer-within hits (tighter), fall back to
// rect intersection so large drop zones are still reachable at the edges.
const collisionDetection: CollisionDetection = (args) => {
    const within = pointerWithin(args);
    return within.length > 0 ? within : rectIntersection(args);
};

interface Props {
    channelId: number;
    plan: PlanInfo | undefined;
}

/**
 * Rearrange tab. Loads the existing widget layout for a single page and lets the user
 * drag regions, layouts, and widgets into a new order before saving back to that same page.
 * There is no source panel — the page's own content seeds the draft.
 */
export function RearrangeTab({ channelId }: Props) {
    const { mutate } = useSWRConfig();
    const { duplicate, isLoading } = useDuplicate();

    const [templateFile, setTemplateFile] = useState<string | null>(null);
    const [entityId, setEntityId] = useState<string | null>(null);

    // draftEdits is null when the user has not yet made any changes (draft = auto-seeded state).
    // Once set, isDirty = true and the Save button appears.
    const [draftEdits, setDraftEdits] = useState<{ key: string; regions: DraftRegion[] } | null>(null);

    const templateConfig = templateFile ? TEMPLATE_CONFIG[templateFile] : null;
    // Singleton templates (home, contact-us) have no entity — the page is uniquely addressed
    // by template alone so entityId stays null and is still valid.
    const isSingleton = templateConfig?.entityType === null;
    const pageSelected = templateFile !== null && (isSingleton || entityId !== null);

    const { data: snapshot, isLoading: snapshotLoading } = usePageSnapshot(
        channelId,
        pageSelected ? templateFile : null,
        entityId,
    );

    // Key changes whenever the selected page changes so stale edits don't bleed across pages.
    const draftContextKey = `rearrange::${channelId}::${templateFile ?? ''}::${entityId ?? ''}`;

    // Seed the draft from the live snapshot. Re-derived whenever the snapshot changes, but
    // only used when no explicit edits have been made yet (draftEdits.key !== draftContextKey).
    const autoDraftRegions = useMemo<DraftRegion[]>(() => {
        if (!pageSelected || snapshot === undefined) return [];
        return snapshot.regions.map((region) => ({
            regionName: region.name,
            items: region.children.map((node, index) =>
                createDraftRegionItem(node, {
                    draftId: `draft::existing::${region.name}::${index}`,
                    isNew: false,
                }),
            ),
        }));
    }, [pageSelected, snapshot]);

    const draftRegions =
        draftEdits?.key === draftContextKey ? draftEdits.regions : autoDraftRegions;

    // True only after the user has made at least one edit to the current page's draft.
    const isDirty = draftEdits?.key === draftContextKey;

    const totalItems = useMemo(() => countDraftEntries(draftRegions), [draftRegions]);

    const setDraftRegions = useCallback(
        (update: DraftRegion[] | ((prev: DraftRegion[]) => DraftRegion[])) => {
            setDraftEdits((prev) => {
                const current = prev?.key === draftContextKey ? prev.regions : autoDraftRegions;
                const next = typeof update === 'function' ? update(current) : update;
                return { key: draftContextKey, regions: next };
            });
        },
        [autoDraftRegions, draftContextKey],
    );

    const handleTemplateChange = (t: string) => {
        setTemplateFile(t);
        setEntityId(null);
        setDraftEdits(null);
    };

    const handleEntityChange = (id: string | null) => {
        setEntityId(id);
        setDraftEdits(null);
    };

    // ── Draft mutations ───────────────────────────────────────────────────────

    const handleDraftRemove = useCallback((draftId: string) => {
        setDraftRegions((prev) => removeDraftEntity(prev, draftId));
    }, [setDraftRegions]);

    const handleDraftDuplicate = useCallback((draftId: string) => {
        setDraftRegions((prev) => duplicateDraftEntity(prev, draftId));
    }, [setDraftRegions]);

    const handleLayoutColumnChange = useCallback((layoutDraftId: string, nextCount: number) => {
        setDraftRegions((prev) => updateLayoutColumnCount(prev, layoutDraftId, nextCount));
    }, [setDraftRegions]);

    const handleColumnWidthsChange = useCallback((layoutDraftId: string, newWidths: number[]) => {
        setDraftRegions((prev) => updateLayoutColumnWidths(prev, layoutDraftId, newWidths));
    }, [setDraftRegions]);

    // ── Drag-and-drop (draft-only reordering, no source panel) ───────────────

    const { activeDraftNode, sensors, handleDragStart, handleDragOver, handleDragEnd } =
        useDragDrop({ destinationDraftRegions: draftRegions, setDestinationDraftRegions: setDraftRegions });

    // ── Save ─────────────────────────────────────────────────────────────────

    const handleSave = async () => {
        if (!templateFile || !pageSelected) return;
        const finalRegions = buildFinalRegionsFromDraft(draftRegions);
        // Source and destination are the same page — we're publishing the reordered layout back.
        const result = await duplicate({
            channelId,
            sourceTemplate: templateFile,
            sourceEntityId: entityId,
            destTemplate: templateFile,
            destEntityId: entityId,
            mode: 'selective',
            finalRegions,
            mergeStrategy: 'overwrite',
        });
        if (!result) {
            toast.error('Failed to save layout changes.');
            return;
        }
        toast.success('Layout saved.');
        const snapshotKey = buildPageSnapshotKey(channelId, templateFile, result.destEntityId);
        if (snapshotKey) await mutate(snapshotKey);
        setDraftEdits(null);
    };

    return (
        <DndContext
            sensors={sensors}
            collisionDetection={collisionDetection}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDragEnd={handleDragEnd}
        >
            <PanelErrorBoundary label="Rearrange tab">
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">

                    {/* ── Controls ── */}
                    <div className="shrink-0 border-b border-border bg-muted/30 px-4 py-3">
                        <div className="flex flex-col gap-2">
                            <TemplateSelector
                                id="rearrange-template-select"
                                value={templateFile}
                                onChange={handleTemplateChange}
                            />
                            {templateFile !== null && !isSingleton && (
                                <EntitySelector
                                    templateFile={templateFile}
                                    channelId={channelId}
                                    value={entityId}
                                    onChange={handleEntityChange}
                                    label="Page"
                                />
                            )}
                        </div>
                    </div>

                    {/* ── Scrollable content ── */}
                    <div className="min-h-0 flex-1 overflow-y-auto p-4">

                        {!templateFile && (
                            <p className="py-8 text-center text-sm text-muted-foreground">
                                Select a template to get started.
                            </p>
                        )}

                        {templateFile !== null && !isSingleton && entityId === null && (
                            <p className="py-8 text-center text-sm text-muted-foreground">
                                Select a page to load its layout.
                            </p>
                        )}

                        {pageSelected && snapshotLoading && (
                            <div className="flex flex-col gap-2">
                                <Skeleton className="h-10 w-full rounded-lg" />
                                <Skeleton className="h-16 w-full rounded-lg" />
                                <Skeleton className="h-10 w-full rounded-lg" />
                            </div>
                        )}

                        {pageSelected && !snapshotLoading && totalItems === 0 && (
                            <p className="py-8 text-center text-sm text-muted-foreground">
                                This page has no editable widget content.
                            </p>
                        )}

                        {pageSelected && !snapshotLoading && totalItems > 0 && (
                            <div className="flex flex-col gap-3">
                                <p className="text-xs text-muted-foreground">
                                    Drag the grip handle to reorder. Changes are not saved until you click{' '}
                                    <span className="font-medium">Save changes</span>.
                                </p>
                                {draftRegions.map((dr) => (
                                    <div key={dr.regionName} className="flex flex-col gap-1.5">
                                        <p className="font-mono text-xs font-medium text-muted-foreground">
                                            {dr.regionName}
                                        </p>
                                        <DroppableRegion
                                            regionName={dr.regionName}
                                            draftItems={dr.items}
                                            onRemove={handleDraftRemove}
                                            onDuplicate={handleDraftDuplicate}
                                            onChangeLayoutColumns={handleLayoutColumnChange}
                                            onChangeColumnWidths={handleColumnWidthsChange}
                                        />
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* ── Action bar — only visible when there are unsaved changes ── */}
                    {isDirty && (
                        <div className="flex shrink-0 items-center justify-end border-t border-border bg-background px-4 py-3">
                            <Button size="sm" onClick={handleSave} disabled={isLoading}>
                                {isLoading ? <Loader2 className="animate-spin" /> : <Save />}
                                Save changes
                            </Button>
                        </div>
                    )}
                </div>
            </PanelErrorBoundary>

            <DragOverlay>
                {activeDraftNode ? (
                    <div className="rotate-1 opacity-90 shadow-lg will-change-transform">
                        {activeDraftNode.type === 'widget' ? (
                            <WidgetCard widget={activeDraftNode} showDragHandle />
                        ) : (
                            <LayoutCard layout={activeDraftNode} />
                        )}
                    </div>
                ) : null}
            </DragOverlay>
        </DndContext>
    );
}
