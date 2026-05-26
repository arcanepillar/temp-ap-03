'use client';

import { useCallback, useMemo, useState } from 'react';
import {
    DndContext,
    DragOverlay,
    pointerWithin,
    rectIntersection,
    type CollisionDetection,
} from '@dnd-kit/core';
import { useSWRConfig } from 'swr';
import { toast } from 'sonner';
import { ActionBar } from './action-bar';
import { DestinationPanel, EMPTY_PAGE } from './destination-panel';
import { LayoutCard } from './layout-card';
import type { NewPageData } from './new-page-form';
import { PanelErrorBoundary } from './panel-error-boundary';
import { SourcePanel } from './source-panel';
import { WidgetCard } from './widget-card';
import { buildPageSnapshotKey, usePageSnapshot } from '@/hooks/use-page-snapshot';
import { useDuplicate } from '@/hooks/use-duplicate';
import { useDragDrop } from '@/hooks/use-drag-drop';
import {
    addAllSourceItemsToDraft,
    collectSourceTopLevelStagingIds,
    collectDraftStagingIds,
    countDraftEntries,
    createDraftLayout,
    createDraftRegionItem,
    duplicateDraftEntity,
    ensureRegion,
    hasDraftStagingId,
    insertRegionItem,
    moveItemToRegion,
    removeDraftByStagingId,
    removeDraftEntity,
    updateLayoutColumnCount,
    updateLayoutColumnWidths,
} from '@/lib/services/destination-draft';
import { buildFinalRegionsFromDraft } from '@/lib/services/duplication';
import type {
    DraftRegion,
    DraftRegionItem,
    LayoutNode,
    PlanInfo,
    WidgetNode,
} from '@/types';
import { TEMPLATE_CONFIG } from '@/types';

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
 * Pro/Plus widget editor tab. Owns all drag-drop state, the unified destination draft,
 * and the selective-copy publish flow. Extracted from PageDuplicator so the Duplicate
 * and Multi-Page tabs can live independently.
 */
export function WidgetEditorTab({ channelId, plan }: Props) {
    const { mutate } = useSWRConfig();
    const { duplicate, isLoading } = useDuplicate();

    const isPro = plan?.tier === 'pro' || plan?.tier === 'plus';

    const [templateFile, setTemplateFile] = useState<string | null>(null);
    const [sourceEntityId, setSourceEntityId] = useState<string | null>(null);
    const [destTemplateFile, setDestTemplateFile] = useState<string | null>(null);
    const [destMode, setDestMode] = useState<'existing' | 'new'>('existing');
    const [destEntityId, setDestEntityId] = useState<string | null>(null);
    const [newPageData, setNewPageData] = useState<NewPageData>(EMPTY_PAGE);
    const [draftEdits, setDraftEdits] = useState<{ key: string; regions: DraftRegion[] } | null>(null);

    // Singleton templates (pages/home, pages/contact-us) have entityType === null — there is
    // exactly one such page per channel, so no entity id is needed to address them.
    const destTemplateConfig = destTemplateFile ? TEMPLATE_CONFIG[destTemplateFile] : null;
    const destIsSingleton = destTemplateConfig?.entityType === null;

    const { data: sourceSnapshot } = usePageSnapshot(channelId, templateFile, sourceEntityId);
    const sourceRegionNames = useMemo(
        () => sourceSnapshot?.regions.map((r) => r.name) ?? [],
        [sourceSnapshot],
    );

    // Singleton destinations load without an entity id — the snapshot API accepts entityId null
    // for templates that have no entity type.
    const showDestSnapshot = destMode === 'existing' && destTemplateFile !== null && (destIsSingleton || destEntityId !== null);
    const { data: destSnapshot, isLoading: destSnapshotLoading } = usePageSnapshot(
        channelId,
        showDestSnapshot ? destTemplateFile : null,
        destEntityId,
    );

    const draftContextKey = `${channelId}::${templateFile ?? ''}::${destTemplateFile ?? ''}::${destMode}::${destEntityId ?? ''}::${destMode === 'new' ? (sourceEntityId ?? '') : ''}`;

    const autoDraftRegions = useMemo<DraftRegion[]>(() => {
        if (destMode === 'existing') {
            // Singletons have no entity id but are still valid existing destinations.
            if (!destIsSingleton && destEntityId === null) return [];
            if (destSnapshot === undefined) return [];
            const existingRegions: DraftRegion[] = (destSnapshot?.regions ?? []).map((region) => ({
                regionName: region.name,
                items: region.children.map((node, index) => createDraftRegionItem(node, {
                    draftId: `draft::existing::${region.name}::${index}`,
                    isNew: false,
                })),
            }));
            const existingNames = new Set(existingRegions.map((r) => r.regionName));
            const extraRegions = sourceRegionNames
                .filter((name) => !existingNames.has(name))
                .map((name) => ({ regionName: name, items: [] as DraftRegionItem[] }));
            return [...existingRegions, ...extraRegions];
        }
        return sourceRegionNames.map((name) => ({ regionName: name, items: [] }));
    }, [destEntityId, destIsSingleton, destMode, destSnapshot, sourceRegionNames]);

    const destinationDraftRegions =
        draftEdits?.key === draftContextKey ? draftEdits.regions : autoDraftRegions;

    const checkedStagingIds = useMemo(
        () => collectDraftStagingIds(destinationDraftRegions),
        [destinationDraftRegions],
    );

    const setDestinationDraftRegions = useCallback(
        (update: DraftRegion[] | ((prev: DraftRegion[]) => DraftRegion[])) => {
            setDraftEdits((prev) => {
                const current = prev?.key === draftContextKey ? prev.regions : autoDraftRegions;
                const next = typeof update === 'function' ? update(current) : update;
                return { key: draftContextKey, regions: next };
            });
        },
        [autoDraftRegions, draftContextKey],
    );

    const templateConfig = templateFile ? TEMPLATE_CONFIG[templateFile] : null;
    const sourceIsValid = templateFile !== null && (templateConfig?.entityType === null || sourceEntityId !== null);
    const destIsValid =
        destTemplateFile !== null &&
        (destMode === 'existing'
            // Singleton dest pages (home, contact-us) have no entity id — they are inherently valid
            // once the template is selected.
            ? (destIsSingleton || destEntityId !== null)
            : newPageData.name.trim() !== '' && newPageData.url.trim() !== '');

    // When the source is a singleton (home, contact-us) exclude it from dest options: there is only
    // one such page per channel, so copying it to itself is a no-op.
    const sourceIsSingleton = templateConfig?.entityType === null;
    const destExcludeKeys = sourceIsSingleton && templateFile ? [templateFile] : [];

    const canCopy = sourceIsValid && destIsValid;
    const totalDraftItems = useMemo(() => countDraftEntries(destinationDraftRegions), [destinationDraftRegions]);
    const canCopySelected = canCopy && totalDraftItems > 0;

    const sourceTopLevelStagingIds = useMemo(
        () => sourceSnapshot ? collectSourceTopLevelStagingIds(sourceSnapshot.regions) : [],
        [sourceSnapshot],
    );
    const allSourceItemsMoved = useMemo(
        () => sourceTopLevelStagingIds.length > 0 && sourceTopLevelStagingIds.every((id) => checkedStagingIds.has(id)),
        [checkedStagingIds, sourceTopLevelStagingIds],
    );
    const sameTemplateType = templateFile !== null && templateFile === destTemplateFile;
    const canStageAllToDraft = Boolean(
        sourceSnapshot && (destMode === 'new' ? templateFile : (destIsSingleton || destEntityId !== null) && destSnapshot !== undefined),
    );
    const showSourceCopyAllButtons = Boolean(
        sourceSnapshot && sourceTopLevelStagingIds.length > 0 && !allSourceItemsMoved && sameTemplateType,
    );

    // Single handler for both widget and layout checkbox toggles — discriminated by item.type.
    const handleItemCheckedChange = useCallback(
        (stagingId: string, item: WidgetNode | LayoutNode, regionName: string, checked: boolean) => {
            if (checked) {
                setDestinationDraftRegions((prev) => {
                    if (hasDraftStagingId(prev, stagingId)) return prev;
                    const draftItem = item.type === 'layout'
                        ? createDraftLayout(item, { isNew: true, sourceRegionName: regionName, stagingId })
                        : createDraftRegionItem(item, { isNew: true, sourceRegionName: regionName, stagingId });
                    return insertRegionItem(ensureRegion(prev, regionName), regionName, draftItem);
                });
                return;
            }
            setDestinationDraftRegions((prev) => removeDraftByStagingId(prev, stagingId));
        },
        [setDestinationDraftRegions],
    );

    const handleDraftRemove = useCallback((draftId: string) => {
        setDestinationDraftRegions((prev) => removeDraftEntity(prev, draftId));
    }, [setDestinationDraftRegions]);

    const handleDraftDuplicate = useCallback((draftId: string) => {
        setDestinationDraftRegions((prev) => duplicateDraftEntity(prev, draftId));
    }, [setDestinationDraftRegions]);

    const handleChangeRegion = useCallback((draftId: string, newRegionName: string) => {
        setDestinationDraftRegions((prev) => moveItemToRegion(prev, draftId, newRegionName));
    }, [setDestinationDraftRegions]);

    const handleCopyAllToDraft = useCallback(() => {
        if (!sourceSnapshot || !canStageAllToDraft) return;
        setDestinationDraftRegions((prev) => addAllSourceItemsToDraft(prev, sourceSnapshot.regions));
    }, [canStageAllToDraft, setDestinationDraftRegions, sourceSnapshot]);

    const handleLayoutColumnChange = useCallback(
        (layoutDraftId: string, nextCount: number) => {
            setDestinationDraftRegions((prev) => updateLayoutColumnCount(prev, layoutDraftId, nextCount));
        },
        [setDestinationDraftRegions],
    );

    const handleColumnWidthsChange = useCallback(
        (layoutDraftId: string, newWidths: number[]) => {
            setDestinationDraftRegions((prev) => updateLayoutColumnWidths(prev, layoutDraftId, newWidths));
        },
        [setDestinationDraftRegions],
    );

    const { activeDragData, activeDraftNode, sensors, handleDragStart, handleDragOver, handleDragEnd } =
        useDragDrop({ destinationDraftRegions, setDestinationDraftRegions });

    const handleTemplateChange = (template: string) => {
        setTemplateFile(template);
        setSourceEntityId(null);
        setDraftEdits(null);
    };

    const handleDestTemplateChange = (template: string) => {
        setDestTemplateFile(template);
        setDestEntityId(null);
        setDraftEdits(null);
    };

    const handleCopy = async (mergeStrategy: 'overwrite' | 'merge', mode: 'full' | 'selective') => {
        if (!templateFile || !destTemplateFile) return;
        const finalRegions = mode === 'selective' ? buildFinalRegionsFromDraft(destinationDraftRegions) : undefined;
        const result = await duplicate({
            channelId,
            sourceTemplate: templateFile,
            destTemplate: destTemplateFile,
            sourceEntityId,
            destEntityId: destMode === 'existing' ? destEntityId : null,
            newPageData: destMode === 'new' ? newPageData : undefined,
            mode,
            finalRegions,
            mergeStrategy,
        });

        if (!result) {
            toast.error('Duplication failed', { description: 'Check that both source and destination pages exist.' });
            return;
        }

        toast.success('Page duplicated successfully!', { description: `Content copied to page #${result.destEntityId}.` });

        const snapshotKey = buildPageSnapshotKey(channelId, destTemplateFile, result.destEntityId);
        setDestMode('existing');
        setDestEntityId(result.destEntityId);
        setNewPageData(EMPTY_PAGE);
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
            <div className="flex min-h-0 flex-1 overflow-hidden">
                <div className="flex min-h-0 w-1/2 min-w-0 flex-col border-r border-border">
                    <PanelErrorBoundary label="Source panel">
                        <SourcePanel
                            channelId={channelId}
                            templateFile={templateFile}
                            entityId={sourceEntityId}
                            onTemplateChange={handleTemplateChange}
                            onEntityChange={setSourceEntityId}
                            isPro={isPro}
                            checkedStagingIds={checkedStagingIds}
                            onCheckedChange={handleItemCheckedChange}
                            onLayoutCheckedChange={handleItemCheckedChange}
                            showCopyAllButtons={showSourceCopyAllButtons}
                            copyAllDisabled={!canStageAllToDraft || isLoading}
                            onCopyAll={handleCopyAllToDraft}
                        />
                    </PanelErrorBoundary>
                </div>

                <div className="flex min-h-0 w-1/2 min-w-0 flex-col">
                    <PanelErrorBoundary label="Destination panel">
                        <DestinationPanel
                            channelId={channelId}
                            destTemplateFile={destTemplateFile}
                            onDestTemplateChange={handleDestTemplateChange}
                            excludeKeys={destExcludeKeys}
                            destEntityId={destEntityId}
                            destMode={destMode}
                            newPageData={newPageData}
                            onDestEntityChange={(id) => { setDestEntityId(id); setDraftEdits(null); }}
                            onDestModeChange={(mode) => { setDestMode(mode); setDraftEdits(null); }}
                            onNewPageDataChange={setNewPageData}
                            isPro={isPro}
                            destinationDraftRegions={destinationDraftRegions}
                            onDraftRemove={handleDraftRemove}
                            onDraftDuplicate={handleDraftDuplicate}
                            onChangeRegion={handleChangeRegion}
                            onChangeLayoutColumns={handleLayoutColumnChange}
                            onChangeColumnWidths={handleColumnWidthsChange}
                            destSnapshotLoading={destSnapshotLoading}
                            sourceTemplateFile={templateFile}
                            sourceEntityId={sourceEntityId}
                        />
                    </PanelErrorBoundary>
                </div>
            </div>

            <ActionBar
                canCopy={canCopy}
                canCopySelected={canCopySelected}
                canFullCopy={sameTemplateType}
                isPro={isPro ?? false}
                isNewDest={destMode === 'new'}
                onCopy={handleCopy}
                isLoading={isLoading}
                planTier={plan?.tier}
                planRemaining={plan?.remaining}
            />

            <DragOverlay>
                {activeDragData?.type === 'source-widget' ? (
                    <div className="rotate-1 opacity-90 shadow-lg will-change-transform">
                        <WidgetCard widget={activeDragData.widget} showDragHandle />
                    </div>
                ) : activeDragData?.type === 'source-layout' ? (
                    <div className="rotate-1 opacity-90 shadow-lg will-change-transform">
                        <LayoutCard layout={activeDragData.layout} />
                    </div>
                ) : activeDraftNode ? (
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
