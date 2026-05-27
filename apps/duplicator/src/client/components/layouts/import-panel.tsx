'use client';

import { useRef, useState } from 'react';
import { Upload, FileJson, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { TemplateSelector } from '@/src/client/components/page-duplicator/template-selector';
import { EntitySelector } from '@/src/client/components/page-duplicator/entity-selector';
import { WidgetMappingStep } from './widget-mapping-step';
import { RegionReconciliationStep } from './region-reconciliation-step';
import { useAppShell } from '@/context/app-shell';
import { useWidgetTemplates } from '@/hooks/use-widget-templates';
import { useSessionInfo } from '@/hooks/use-session-info';
import { useTemplateRegions } from '@/hooks/use-template-regions';
import { TEMPLATE_CONFIG } from '@/types';
import { resolveWidgetUuids, applyMappingDecisions } from '@/lib/services/widget-mapping';
import type { Region } from '@/types';
import type { WidgetMappingDecision, MappedWidget } from '@/lib/services/widget-mapping';

interface ParsedLayout {
    templateFile: string | null;
    entityId: string | null;
    channelId: number;
    /** Store hash embedded during export — used to detect cross-store imports. */
    storeHash: string | null;
    regions: Region[];
    regionCount: number;
    exportedAt: string | null;
}

function parseLayoutFile(raw: string): ParsedLayout {
    const parsed = JSON.parse(raw);

    // Support both the full export envelope and a bare Region[] array.
    const regions: Region[] = Array.isArray(parsed) ? parsed : (parsed.regions ?? []);
    if (!Array.isArray(regions)) {
        throw new Error('File does not contain a valid regions array.');
    }
    // Empty regions is valid — it means "clear all widgets from this page."
    // BC accepts an empty regions payload and the export panel allows exporting empty pages.

    return {
        templateFile: parsed.templateFile ?? null,
        entityId: parsed.entityId ?? null,
        channelId: typeof parsed.channelId === 'number' ? parsed.channelId : 1,
        storeHash: typeof parsed.storeHash === 'string' ? parsed.storeHash : null,
        regions,
        regionCount: regions.length,
        exportedAt: parsed.exportedAt ?? null,
    };
}

/**
 * Accepts a layout JSON file (from the Export panel or a manual edit) and
 * publishes it to a user-selected destination page. The template and entity
 * selectors are pre-populated from the file's metadata but remain editable.
 *
 * Widget UUID remapping is triggered whenever the source channel differs from
 * the current channel (same store or cross-store). Each BC channel can have a
 * different theme with different widget template UUIDs. Arcane-managed widgets
 * are identified via `_arcane_widget_id` embedded during export; unrecognised
 * widgets are presented for manual mapping.
 */
export function ImportPanel() {
    const { channelId } = useAppShell();
    const { data: sessionInfo, isLoading: sessionInfoLoading } = useSessionInfo();
    const fileRef = useRef<HTMLInputElement>(null);

    const [parsed, setParsed]             = useState<ParsedLayout | null>(null);
    const [templateFile, setTemplateFile] = useState<string | null>(null);
    const [entityId, setEntityId]         = useState<string | null>(null);
    const [importing, setImporting]       = useState(false);

    // Widget mapping state — populated when needsWidgetRemap is true.
    // allWidgets holds every distinct widget type from the file with auto-resolved
    // UUIDs pre-filled; the mapping UI shows this full list for user review/override.
    const [allWidgets, setAllWidgets]           = useState<MappedWidget[]>([]);
    const [showMappingStep, setShowMappingStep] = useState(false);

    // Region reconciliation state — populated when source region names don't all
    // exist in the destination template. The step lets the user drag source items
    // into valid destination region buckets before submitting.
    const [showRegionStep, setShowRegionStep]             = useState(false);
    // Holds the post-widget-mapping regions waiting for region reconciliation.
    const [pendingRegions, setPendingRegions]             = useState<Region[]>([]);

    // Widget UUID remapping is needed when the source channel differs from the destination,
    // or when the file is from a different store. Channel is the primary key — same channel
    // means same theme means same UUIDs, regardless of storeHash presence.
    //
    // Decision table:
    //   same channelId                          → no remap (UUIDs are valid)
    //   different channelId                     → remap (different theme, different UUIDs)
    //   same channelId, different storeHash     → remap (different store, UUIDs are invalid)
    //   same channelId, storeHash absent        → no remap (assume same store/channel)
    const sessionStoreHash = sessionInfo?.storeHash ?? null;
    const channelChanged = parsed !== null && parsed.channelId !== channelId;
    const storeChanged = parsed !== null &&
        parsed.storeHash !== null &&
        sessionStoreHash !== null &&
        parsed.storeHash !== sessionStoreHash;
    const needsWidgetRemap = parsed !== null && (channelChanged || storeChanged);

    // Fetch widget templates for the destination channel as soon as remapping is needed.
    // The channel_id filter ensures only templates valid for the destination channel are
    // returned — each channel can have a different theme with different enabled templates.
    const { data: widgetTemplatesData, isLoading: widgetTemplatesLoading, error: widgetTemplatesError } = useWidgetTemplates(
        channelId,
        needsWidgetRemap || showMappingStep,
    );
    const destTemplates = widgetTemplatesData?.data ?? [];

    // Fetch destination template's region names as soon as a template is selected.
    // Used to detect region mismatches: if any source region name isn't in this list,
    // the reconciliation step is shown so the user can remap content manually.
    const { data: destRegionsData, isLoading: destRegionsLoading } = useTemplateRegions(
        templateFile,
        parsed !== null && templateFile !== null,
    );
    // Strip --global regions — they are theme-wide and should never be import targets.
    // Matching the same convention as filterGlobalRegions in the duplication service.
    const destRegionNames = (destRegionsData?.data ?? [])
        .map((r) => r.name)
        .filter((name) => !name.endsWith('--global'));

    // A mismatch exists when at least one source region name is absent from the
    // destination template's region list. Singleton templates (home, contact-us) can
    // have different region sets even for the same templateFile, so we always check.
    const sourceRegionNames = parsed?.regions.map((r) => r.name) ?? [];
    const hasRegionMismatch =
        parsed !== null &&
        destRegionNames.length > 0 &&
        sourceRegionNames.some((name) => !destRegionNames.includes(name));

    function handleTemplateChange(v: string) {
        setTemplateFile(v);
        setEntityId(null);
    }

    function handleFile(file: File) {
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const layout = parseLayoutFile(e.target?.result as string);
                setParsed(layout);
                // Pre-populate selectors from file metadata.
                setTemplateFile(layout.templateFile);
                setEntityId(layout.entityId);
                // Reset mapping state for the new file.
                setAllWidgets([]);
                setShowMappingStep(false);
            } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Could not parse file.');
            }
        };
        reader.readAsText(file);
    }

    function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        if (file) handleFile(file);
        // Reset so the same file can be re-selected after clearing.
        e.target.value = '';
    }

    function handleDrop(e: React.DragEvent<HTMLDivElement>) {
        e.preventDefault();
        const file = e.dataTransfer.files?.[0];
        if (file?.type === 'application/json' || file?.name.endsWith('.json')) {
            handleFile(file);
        } else {
            toast.error('Please drop a .json file.');
        }
    }

    function clearFile() {
        setParsed(null);
        setTemplateFile(null);
        setEntityId(null);
        setAllWidgets([]);
        setShowMappingStep(false);
        setShowRegionStep(false);
        setPendingRegions([]);
    }

    const needsEntity = templateFile ? (TEMPLATE_CONFIG[templateFile]?.entityType !== null) : false;
    // Cross-type imports (e.g. pages/home → pages/product) are allowed because the
    // region reconciliation step lets the user manually place source content into the
    // destination template's regions. We still surface a warning so the user is aware.
    const templateMismatch = parsed?.templateFile != null && templateFile != null && templateFile !== parsed.templateFile;
    // Block import while session info is loading (needsWidgetRemap is indeterminate),
    // while widget templates are fetching for a known remap scenario, or while the
    // destination template's region list is still loading or not yet fetched.
    // destRegionsData being undefined (not yet fetched) must also block — SWR's
    // isLoading starts false before the first request fires, leaving a window where
    // the button would be enabled but destRegionNames is still [].
    const destRegionsReady = destRegionsData !== undefined;
    const isLoadingRemap = parsed !== null && (
        sessionInfoLoading ||
        (needsWidgetRemap && widgetTemplatesLoading) ||
        (templateFile !== null && (!destRegionsReady || destRegionsLoading))
    );
    const widgetTemplatesFailed = needsWidgetRemap && !!widgetTemplatesError && !widgetTemplatesLoading;
    const canImport = parsed !== null && templateFile !== null && (!needsEntity || entityId !== null) && !isLoadingRemap && !widgetTemplatesFailed;

    /**
     * Checks whether the given regions need region reconciliation before submitting.
     *
     * Two triggers:
     *  1. Cross-type import (templateMismatch) — always needs reconciliation because the
     *     source and destination templates have fundamentally different region sets. We
     *     cannot rely on destRegionNames here because BC's /content/regions endpoint
     *     returns [] for some themes, which would otherwise silently skip the step.
     *  2. Same-type import where at least one source region name is absent from the
     *     destination template's known region list (and BC returned a non-empty list).
     */
    function maybeShowRegionStep(regions: Region[]) {
        const regionNamesInPayload = regions.map((r) => r.name);

        let needsReconciliation: boolean;
        if (destRegionNames.length > 0) {
            // BC returned a region list for this template — check for any source region
            // name that isn't a valid destination region.
            needsReconciliation = regionNamesInPayload.some(
                (name) => !destRegionNames.includes(name),
            );
        } else {
            // BC returned no region list for this template (theme-dependent). Fall back to
            // templateMismatch: if the source and destination template types differ, the
            // region sets almost certainly differ too and the step should show.
            // Same-type imports with no BC region data pass through — we have no signal
            // that anything is wrong so submitting as-is is the least surprising behaviour.
            needsReconciliation = templateMismatch;
        }

        if (needsReconciliation) {
            setPendingRegions(regions);
            setShowRegionStep(true);
            return;
        }
        submitImport(regions);
    }

    /**
     * Initiates import. When widget remapping is needed, resolves UUIDs against the
     * destination store's template list and always shows the mapping step so the user
     * can review before committing — even when all widgets were auto-resolved.
     * After mapping (or immediately when no remap is needed), checks for region mismatches.
     */
    async function handleImport() {
        if (!parsed || !templateFile) return;

        if (needsWidgetRemap) {
            const { allWidgets: resolved } = resolveWidgetUuids(parsed.regions, destTemplates);

            setAllWidgets(resolved);

            // Skip the mapping UI only when there are no widgets at all in the layout.
            // When widgets exist — even all auto-resolved — show the step so the user
            // can review before committing.
            if (resolved.length === 0) {
                maybeShowRegionStep(parsed.regions);
                return;
            }

            setShowMappingStep(true);
            return;
        }

        maybeShowRegionStep(parsed.regions);
    }

    /**
     * Called when the user clicks "Apply & import" in the widget mapping step.
     * Applies the mapping decisions to the original parsed regions, then checks
     * whether region reconciliation is also needed before submitting.
     */
    function handleMappingApply(decisions: WidgetMappingDecision[]) {
        if (!parsed) return;
        const remappedRegions = applyMappingDecisions(parsed.regions, decisions);
        setShowMappingStep(false);
        maybeShowRegionStep(remappedRegions);
    }

    /**
     * Called when the user clicks "Apply & import" in the region reconciliation step.
     * The step has already produced a valid Region[] using only destination region names.
     */
    function handleRegionApply(regions: Region[]) {
        setShowRegionStep(false);
        setPendingRegions([]);
        submitImport(regions);
    }

    async function submitImport(regions: Region[]) {
        if (!parsed || !templateFile) return;
        setImporting(true);

        try {
            const res = await fetch('/api/layouts/import', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    channelId,
                    templateFile,
                    entityId: entityId ?? undefined,
                    regions,
                }),
            });

            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                throw new Error(body.message ?? `Server error ${res.status}`);
            }

            toast.success('Layout imported successfully.');
            clearFile();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Import failed.');
        } finally {
            setImporting(false);
        }
    }

    // Labels shown in the file summary badge when remapping or reconciliation will be needed.
    const remapLabel = storeChanged ? 'cross-store' : channelChanged ? 'cross-channel' : null;

    return (
        <section className="rounded-xl border border-border p-5">
            <h3 className="mb-4 text-sm font-semibold">Import layout</h3>

            {!parsed ? (
                <div
                    className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border p-8 text-center transition-colors hover:border-primary/50 hover:bg-muted/30"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={handleDrop}
                    onClick={() => fileRef.current?.click()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && fileRef.current?.click()}
                >
                    <Upload className="size-6 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">
                        Drop a layout JSON file or <span className="text-foreground underline">browse</span>
                    </p>
                    <input
                        ref={fileRef}
                        type="file"
                        accept=".json,application/json"
                        className="hidden"
                        onChange={handleInputChange}
                    />
                </div>
            ) : (
                <div className="flex flex-col gap-3">
                    {/* File summary */}
                    <div className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2">
                        <div className="flex items-center gap-2">
                            <FileJson className="size-4 shrink-0 text-muted-foreground" />
                            <div>
                                <p className="text-xs font-medium">
                                    {parsed.regionCount} region{parsed.regionCount !== 1 ? 's' : ''}
                                    {remapLabel && (
                                        <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-900/40 dark:text-amber-400">
                                            {remapLabel}
                                        </span>
                                    )}
                                    {hasRegionMismatch && (
                                        <span className="ml-1.5 rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-medium text-orange-700 dark:bg-orange-900/40 dark:text-orange-300">
                                            region mismatch
                                        </span>
                                    )}
                                </p>
                                {parsed.exportedAt && (
                                    <p className="text-[10px] text-muted-foreground">
                                        Exported {new Date(parsed.exportedAt).toLocaleDateString()}
                                    </p>
                                )}
                            </div>
                        </div>
                        <Button variant="ghost" size="sm" onClick={clearFile} aria-label="Remove file">
                            <X className="size-4" />
                        </Button>
                    </div>

                    {/* Step 1 — widget UUID remapping (cross-channel / cross-store) */}
                    {showMappingStep ? (
                        <WidgetMappingStep
                            widgets={allWidgets}
                            destTemplates={destTemplates}
                            isLoadingTemplates={widgetTemplatesLoading}
                            onApply={handleMappingApply}
                            onCancel={() => setShowMappingStep(false)}
                        />
                    ) : showRegionStep ? (
                        /* Step 2 — region reconciliation (source regions ≠ destination template regions).
                           When BC returns no region list for the destination template (theme-dependent),
                           fall back to the source region names so the user can at least decide what to keep. */
                        <RegionReconciliationStep
                            sourceRegions={pendingRegions}
                            destRegionNames={destRegionNames.length > 0 ? destRegionNames : pendingRegions.map((r) => r.name)}
                            onApply={handleRegionApply}
                            onCancel={() => { setShowRegionStep(false); setPendingRegions([]); }}
                        />
                    ) : (
                        <>
                            {/* Destination selectors */}
                            <TemplateSelector value={templateFile} onChange={handleTemplateChange} id="import-template" />
                            {templateMismatch && (
                                <p className="text-xs text-amber-700 dark:text-amber-400">
                                    This layout was exported from <span className="font-mono">{parsed?.templateFile}</span>. Regions will differ — you'll be able to remap content before importing.
                                </p>
                            )}
                            <EntitySelector
                                templateFile={templateFile}
                                channelId={channelId}
                                value={entityId}
                                onChange={setEntityId}
                                label="Destination page"
                            />

                            {widgetTemplatesFailed && (
                                <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
                                    Could not load widget templates for this channel. Check your connection and try again.
                                </p>
                            )}

                            <Button
                                onClick={handleImport}
                                disabled={!canImport || importing}
                                className="w-full"
                            >
                                {(importing || isLoadingRemap)
                                    ? <Loader2 className="size-4 animate-spin" />
                                    : <Upload className="size-4" />
                                }
                                {importing ? 'Importing…' : isLoadingRemap ? 'Loading…' : 'Import to page'}
                            </Button>
                        </>
                    )}
                </div>
            )}
        </section>
    );
}
