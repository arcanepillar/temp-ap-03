'use client';

import { useEffect } from 'react';
import { EntitySelector } from './entity-selector';
import { TemplateSelector } from './template-selector';
import { NewPageForm, type NewPageData } from './new-page-form';
import { DroppableRegion } from './droppable-region';
import { RegionTree } from './region-tree';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { usePageSnapshot } from '@/hooks/use-page-snapshot';
import { useTemplateRegions } from '@/hooks/use-template-regions';
import { countDraftEntries } from '@/lib/services/destination-draft';
import { TEMPLATE_CONFIG } from '@/types/content';
import type { DraftRegion, FilteredSnapshot } from '@/types';

/** Fills in empty region shells for any template region absent from the snapshot. */
function scaffoldSnapshot(
    snapshot: FilteredSnapshot | undefined,
    templateRegionNames: string[],
): FilteredSnapshot | undefined {
    if (!templateRegionNames.length) return snapshot;
    const regionMap = new Map((snapshot?.regions ?? []).map((r) => [r.name, r]));
    const regions = templateRegionNames.map((name) => regionMap.get(name) ?? { name, children: [] });
    return { regions, globalRegions: snapshot?.globalRegions ?? [] };
}

export const EMPTY_PAGE: NewPageData = { name: '', url: '/', is_visible: true };

interface Props {
    channelId: number;
    destTemplateFile: string | null;
    onDestTemplateChange: (t: string) => void;
    destEntityId: string | null;
    destMode: 'existing' | 'new';
    newPageData: NewPageData;
    onDestEntityChange: (id: string | null) => void;
    onDestModeChange: (mode: 'existing' | 'new') => void;
    onNewPageDataChange: (data: NewPageData) => void;
    isPro?: boolean;
    /** Template keys to hide from the destination template selector (e.g. exclude the source template). */
    excludeKeys?: string[];
    /** When false, hides the widget browsing/editing area — used on the Duplicate tab. */
    showWidgets?: boolean;
    // Pro draft state
    destinationDraftRegions?: DraftRegion[];
    onDraftRemove?: (draftId: string) => void;
    onDraftDuplicate?: (draftId: string) => void;
    onChangeRegion?: (draftId: string, newRegionName: string) => void;
    onChangeLayoutColumns?: (layoutDraftId: string, nextCount: number) => void;
    onChangeColumnWidths?: (layoutDraftId: string, newWidths: number[]) => void;
    destSnapshotLoading?: boolean;
    /** Source template + entity for the Free/Starter new-page preview. */
    sourceTemplateFile?: string | null;
    sourceEntityId?: string | null;
}

/**
 * Destination-side editor/preview. Lower tiers render a read-only snapshot, while Pro
 * switches to the unified draft editor seeded from either the destination snapshot or
 * the source region map.
 */
export function DestinationPanel({
    channelId, destTemplateFile, onDestTemplateChange,
    destEntityId, destMode, newPageData,
    onDestEntityChange, onDestModeChange, onNewPageDataChange,
    isPro,
    excludeKeys,
    showWidgets = true,
    destinationDraftRegions = [],
    onDraftRemove,
    onDraftDuplicate,
    onChangeRegion,
    onChangeLayoutColumns,
    onChangeColumnWidths,
    destSnapshotLoading,
    sourceTemplateFile,
    sourceEntityId,
}: Props) {
    const totalDraftItems = countDraftEntries(destinationDraftRegions);

    // Singleton templates (pages/home, pages/contact-us) have exactly one page per channel —
    // no entity id is needed to address them, and they cannot be created as new pages.
    const destTemplateConfig = destTemplateFile ? TEMPLATE_CONFIG[destTemplateFile] : null;
    const destIsSingleton = destTemplateConfig?.entityType === null;

    // "Create new" only makes sense for pages/page — products, categories, etc. are
    // catalog-managed and cannot be created here.
    const canCreateNew =
        destTemplateFile === null || TEMPLATE_CONFIG[destTemplateFile]?.entityType === 'page';

    // If the user switches to a non-page template while in "new" mode, reset to "existing"
    // so the disabled radio never leaves the form in an invalid visible state.
    useEffect(() => {
        if (!canCreateNew && destMode === 'new') {
            onDestModeChange('existing');
        }
    }, [canCreateNew, destMode, onDestModeChange]);

    // Lower tiers still preview the live destination snapshot because they cannot stage edits client-side.
    // Singleton destinations (home, contact-us) load with entityId null — that is the correct BC API call.
    const { data: freeSnapshot, isLoading: freeLoading } = usePageSnapshot(
        channelId,
        !isPro && destMode === 'existing' && (destIsSingleton || destEntityId !== null) ? destTemplateFile : null,
        destEntityId,
    );

    // Free/Starter new-page preview: load the source snapshot so the user can see exactly what
    // will be written to the new page before they commit. Only fetches when a source page is selected.
    const { data: freeNewPageSourceSnapshot, isLoading: freeNewPageSourceLoading } = usePageSnapshot(
        channelId,
        !isPro && destMode === 'new' && sourceTemplateFile ? sourceTemplateFile : null,
        sourceEntityId ?? null,
    );

    // Always load template regions so the destination panel can show empty region shells
    // even when the page has no widgets yet.
    const { data: templateRegionsData } = useTemplateRegions(
        !isPro && destTemplateFile ? destTemplateFile : null,
    );
    const templateRegionNames = (templateRegionsData?.data ?? []).map((r) => r.name);
    const scaffoldedSnapshot = scaffoldSnapshot(freeSnapshot, templateRegionNames);

    // Existing-page editor waits for the destination snapshot because that snapshot seeds the draft.
    // Singleton templates are valid without an entity id, so treat them as "page selected".
    const destPageSelected = destIsSingleton || destEntityId !== null;
    const showProLoading =
        isPro && destMode === 'existing' && destPageSelected && destSnapshotLoading;

    // New-page mode can show the editor before the page exists because the draft is entirely local.
    const showProEditor =
        isPro &&
        !showProLoading &&
        destinationDraftRegions.length > 0 &&
        (destMode === 'new' || (destMode === 'existing' && destPageSelected));

    const showProEmptyExisting =
        isPro &&
        destMode === 'existing' &&
        destPageSelected &&
        !destSnapshotLoading &&
        destinationDraftRegions.length === 0;

    // Free/Starter existing-page preview
    const showFreeExisting = !isPro && destMode === 'existing' && destPageSelected;

    return (
        <div className="flex h-full flex-col overflow-hidden">

            {/* ── Controls ── */}
            <div className="shrink-0 border-b border-border bg-muted/30 px-4 py-3">
                <div className="mb-3 flex items-center gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                        Destination
                    </p>
                    {isPro && totalDraftItems > 0 && (
                        <Badge variant="secondary" className="text-[10px]">
                            {totalDraftItems} item{totalDraftItems !== 1 ? 's' : ''}
                        </Badge>
                    )}
                </div>

                <div className="flex flex-col gap-2">
                    {isPro ? (
                        <TemplateSelector
                            id="dest-template-select"
                            value={destTemplateFile}
                            onChange={onDestTemplateChange}
                            excludeKeys={excludeKeys}
                        />
                    ) : destTemplateFile ? (
                        <div className="flex flex-col gap-1.5">
                            <p className="text-xs text-muted-foreground">Template</p>
                            <p className="rounded bg-muted/60 px-2 py-1 font-mono text-[11px] text-muted-foreground">
                                {destTemplateFile}
                            </p>
                        </div>
                    ) : null}

                    <RadioGroup
                        value={destMode}
                        onValueChange={(v) => onDestModeChange(v as 'existing' | 'new')}
                        className="flex gap-4"
                    >
                        <div className="flex items-center gap-1.5">
                            <RadioGroupItem value="existing" id="dest-existing" />
                            <Label htmlFor="dest-existing" className="cursor-pointer text-xs">
                                Existing page
                            </Label>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <RadioGroupItem
                                value="new"
                                id="dest-new"
                                disabled={!canCreateNew}
                            />
                            <Label
                                htmlFor="dest-new"
                                className={canCreateNew ? 'cursor-pointer text-xs' : 'cursor-not-allowed text-xs text-muted-foreground/50'}
                            >
                                Create new page
                            </Label>
                            {!canCreateNew && (
                                <span className="text-[10px] text-muted-foreground/60">
                                    — must be created in the BigCommerce catalog
                                </span>
                            )}
                        </div>
                    </RadioGroup>

                    {destMode === 'existing' && !destIsSingleton ? (
                        <EntitySelector
                            templateFile={destTemplateFile}
                            channelId={channelId}
                            value={destEntityId}
                            onChange={onDestEntityChange}
                            label="Page"
                        />
                    ) : destMode === 'new' ? (
                        <NewPageForm value={newPageData} onChange={onNewPageDataChange} />
                    ) : null /* singleton — no entity picker needed */}
                </div>
            </div>

            {/* ── Scrollable content (hidden on Duplicate tab where only selectors matter) ── */}
            {showWidgets && <div className="min-h-0 flex-1 overflow-y-auto p-4">

                {/* ── Pro: await destination template selection ── */}
                {isPro && destTemplateFile === null && (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                        Select a destination template to get started.
                    </p>
                )}

                {/* ── Pro: await destination page selection (skipped for singletons — no entity needed) ── */}
                {isPro && destTemplateFile !== null && destMode === 'existing' && !destIsSingleton && destEntityId === null && (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                        Select a destination page to load the editor.
                    </p>
                )}

                {/* ── Pro: await source page selection ── */}
                {isPro && destTemplateFile !== null && destMode === 'new' && destinationDraftRegions.length === 0 && (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                        Select a source page to set up the destination editor.
                    </p>
                )}

                {/* ── Pro: loading skeleton ── */}
                {showProLoading && (
                    <div className="flex flex-col gap-2">
                        <Skeleton className="h-10 w-full rounded-lg" />
                        <Skeleton className="h-16 w-full rounded-lg" />
                        <Skeleton className="h-10 w-full rounded-lg" />
                    </div>
                )}

                {showProEmptyExisting && (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                        This page has no editable widget content yet. Select a source page to start adding items.
                    </p>
                )}

                {/* ── Pro: unified destination editor ── */}
                {showProEditor && (
                    <div className="flex flex-col gap-3">
                        <p className="text-xs text-muted-foreground">
                            Drag items from the source panel or use checkboxes to add them.
                            Reorder by dragging the grip handle. Items labelled{' '}
                            <span className="font-medium">existing</span> are from the current destination page.
                        </p>
                        {/* Region order comes from the current destination snapshot plus any
                            template-valid regions that only exist on the source side. */}
                        {destinationDraftRegions.map((dr) => (
                            <div key={dr.regionName} className="flex flex-col gap-1.5">
                                <p className="font-mono text-xs font-medium text-muted-foreground">
                                    {dr.regionName}
                                </p>
                                <DroppableRegion
                                    regionName={dr.regionName}
                                    draftItems={dr.items}
                                    onRemove={onDraftRemove ?? (() => {})}
                                    onDuplicate={onDraftDuplicate ?? (() => {})}
                                    onChangeRegion={onChangeRegion}
                                    allRegionNames={destinationDraftRegions.map((r) => r.regionName)}
                                    onChangeLayoutColumns={onChangeLayoutColumns ?? (() => {})}
                                    onChangeColumnWidths={onChangeColumnWidths}
                                />
                            </div>
                        ))}
                    </div>
                )}

                {/* ── Free / Starter: existing content preview ── */}
                {/* scaffoldedSnapshot ensures all template regions appear even when the
                    page has no widget content yet. */}
                {showFreeExisting && (
                        <RegionTree
                            snapshot={scaffoldedSnapshot}
                            isLoading={freeLoading}
                            emptyMessage="Existing page content will appear here."
                        />
                )}

                {/* ── Free / Starter: new-page source content preview ── */}
                {/* Shows the source content that will be written to the new page so the
                    user can verify before copying. Waits for a source page to be selected. */}
                {!isPro && destMode === 'new' && !sourceTemplateFile && (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                        Select a source page — its content will be shown here before copying.
                    </p>
                )}
                {!isPro && destMode === 'new' && sourceTemplateFile && (
                    <>
                        <p className="mb-3 text-xs text-muted-foreground">
                            The following content will be copied to the new page:
                        </p>
                        <RegionTree
                            snapshot={freeNewPageSourceSnapshot}
                            isLoading={freeNewPageSourceLoading}
                            emptyMessage="The source page has no editable widget content."
                        />
                    </>
                )}

                {!isPro && destMode === 'existing' && !destEntityId && (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                        Select a destination page to preview its current content.
                    </p>
                )}
            </div>}
        </div>
    );
}
