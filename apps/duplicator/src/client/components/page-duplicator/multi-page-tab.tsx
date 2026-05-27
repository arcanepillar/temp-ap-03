'use client';

import { useState, useCallback } from 'react';
import { ArrowRight, CheckCircle, Loader2, Plus, XCircle, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Badge } from '@/components/ui/badge';
import { EntitySelector } from './entity-selector';
import { SourcePanel } from './source-panel';
import { TemplateSelector } from './template-selector';
import { DroppableRegion } from './droppable-region';
import { PanelErrorBoundary } from './panel-error-boundary';
import { useTemplateRegions } from '@/hooks/use-template-regions';
import { useDuplicate } from '@/hooks/use-duplicate';
import { TEMPLATE_CONFIG } from '@/types';
import type { PlanInfo, DraftRegion, DuplicateRequest } from '@/types';

// Templates with no entity type are singletons (home, contact-us) and cannot serve as
// multi-destination targets because there is no entity id to address them by.
const SINGLETON_TEMPLATES = Object.entries(TEMPLATE_CONFIG)
    .filter(([, cfg]) => cfg.entityType === null)
    .map(([key]) => key);

type ProgressStatus = 'pending' | 'running' | 'success' | 'failed';

interface ProgressItem {
    label: string;
    status: ProgressStatus;
    error?: string;
}

interface DestinationEntry {
    id: string;
    entityId: string | null;
}

interface Props {
    channelId: number;
    plan?: PlanInfo;
}

/**
 * Plus-plan multi-page tab. The user picks a source and multiple destination pages,
 * then saves to all of them at once. The destination panel shows empty region shells
 * from the template (not existing content) so the same source additions apply cleanly
 * to every target page regardless of their current widget state.
 */
export function MultiPageTab({ channelId }: Props) {
    const { duplicate, isLoading: isSaving } = useDuplicate();

    const [templateFile, setTemplateFile] = useState<string | null>(null);
    const [sourceEntityId, setSourceEntityId] = useState<string | null>(null);

    // Destination template is always independently selectable — source and dest can be
    // any template combination. Singletons (home, contact-us) are excluded from the dest
    // list because they have no entity id, so they can never be valid multi-page targets.
    const [destTemplateFile, setDestTemplateFile] = useState<string | null>(null);

    // Destination: multiple entity selections, resolved against the dest template.
    const [destinations, setDestinations] = useState<DestinationEntry[]>([
        { id: crypto.randomUUID(), entityId: null },
    ]);

    // Draft regions seeded from the dest template — may differ from source.
    // Global regions (--global suffix) are excluded to match filterGlobalRegions in duplication.ts.
    const { data: templateRegionsData } = useTemplateRegions(destTemplateFile);
    const emptyDraftRegions: DraftRegion[] = (templateRegionsData?.data ?? [])
        .filter((r) => !r.name.endsWith('--global'))
        .map((r) => ({
            regionName: r.name,
            items: [],
        }));

    const [mergeStrategy, setMergeStrategy] = useState<DuplicateRequest['mergeStrategy']>('overwrite');
    const [progress, setProgress] = useState<ProgressItem[]>([]);
    const [isRunning, setIsRunning] = useState(false);

    const addDestination = () => {
        setDestinations((prev) => [...prev, { id: crypto.randomUUID(), entityId: null }]);
    };

    const removeDestination = (id: string) => {
        setDestinations((prev) => prev.filter((d) => d.id !== id));
    };

    const setDestinationEntity = (id: string, entityId: string | null) => {
        setDestinations((prev) => prev.map((d) => d.id === id ? { ...d, entityId } : d));
    };

    const validDestinations = destinations.filter((d) => d.entityId !== null);
    // Singleton source templates (home, contact-us) have no entity — sourceEntityId stays null.
    const sourceNeedsEntity = templateFile !== null && !SINGLETON_TEMPLATES.includes(templateFile);
    const canSave =
        templateFile !== null &&
        (!sourceNeedsEntity || sourceEntityId !== null) &&
        destTemplateFile !== null &&
        validDestinations.length > 0 &&
        !isRunning;

    const handleSave = useCallback(async () => {
        if (!templateFile || !destTemplateFile) return;

        const targets = validDestinations;
        const initialProgress: ProgressItem[] = targets.map((d) => ({
            label: `Page #${d.entityId}`,
            status: 'pending',
        }));
        // Clear stale results from any previous run before starting.
        setProgress(initialProgress);
        setIsRunning(true);

        let anyFailed = false;

        for (let i = 0; i < targets.length; i++) {
            const dest = targets[i];

            // Mark this item as running.
            setProgress((prev) => prev.map((item, idx) => idx === i ? { ...item, status: 'running' } : item));

            const result = await duplicate({
                channelId,
                sourceTemplate: templateFile,
                destTemplate: destTemplateFile,
                sourceEntityId,
                destEntityId: dest.entityId,
                mode: 'full',
                mergeStrategy,
            });

            if (result) {
                setProgress((prev) => prev.map((item, idx) => idx === i ? { ...item, status: 'success' } : item));
            } else {
                anyFailed = true;
                setProgress((prev) => prev.map((item, idx) => idx === i ? { ...item, status: 'failed', error: 'Duplication failed' } : item));
            }
        }

        setIsRunning(false);

        if (anyFailed) {
            toast.error('Some pages failed to update. Check the progress list.');
        } else {
            toast.success(`Content copied to ${targets.length} page${targets.length !== 1 ? 's' : ''}.`);
        }
    }, [channelId, destTemplateFile, duplicate, mergeStrategy, sourceEntityId, templateFile, validDestinations]);

    return (
        <div className="flex min-h-0 flex-1 overflow-hidden">
            {/* ── Source panel ── */}
            <div className="flex min-h-0 w-1/2 min-w-0 flex-col border-r border-border">
                <PanelErrorBoundary label="Source panel">
                    <SourcePanel
                        channelId={channelId}
                        templateFile={templateFile}
                        entityId={sourceEntityId}
                        onTemplateChange={(t) => {
                            setTemplateFile(t);
                            setSourceEntityId(null);
                            // Auto-populate dest template to match source for same-template copies.
                            // Singleton templates are excluded from the dest selector, so leave
                            // dest null and let the user pick explicitly in those cases.
                            const isSingleton = SINGLETON_TEMPLATES.includes(t);
                            setDestTemplateFile(isSingleton ? null : t);
                            setDestinations([{ id: crypto.randomUUID(), entityId: null }]);
                        }}
                        onEntityChange={setSourceEntityId}
                        isPro={false}
                        showWidgets={true}
                        checkedStagingIds={new Set()}
                        onCheckedChange={() => {}}
                        onLayoutCheckedChange={() => {}}
                    />
                </PanelErrorBoundary>
            </div>

            {/* ── Destination panel ── */}
            <div className="flex min-h-0 w-1/2 min-w-0 flex-col">
                <div className="flex h-full flex-col overflow-hidden">

                    {/* Controls */}
                    <div className="shrink-0 border-b border-border bg-muted/30 px-4 py-3">
                        <div className="mb-3 flex items-center justify-between">
                            <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                                Destinations
                            </p>
                            <Badge variant="secondary" className="text-[10px]">
                                {validDestinations.length} selected
                            </Badge>
                        </div>

                        {/* Destination template — always independently selectable so source and dest
                            can be any combination of template types. Singletons are excluded. */}
                        <div className="mb-2">
                            <TemplateSelector
                                id="dest-template-select"
                                value={destTemplateFile}
                                onChange={(t) => {
                                    setDestTemplateFile(t);
                                    // Clear entity selections when dest template changes.
                                    setDestinations([{ id: crypto.randomUUID(), entityId: null }]);
                                }}
                                excludeKeys={SINGLETON_TEMPLATES}
                                disabled={!templateFile}
                            />
                        </div>

                        {/* Destination entity list */}
                        <div className="flex flex-col gap-2">
                            {destinations.map((dest) => (
                                <div key={dest.id} className="flex items-center gap-2">
                                    <div className="flex-1">
                                        <EntitySelector
                                            templateFile={destTemplateFile}
                                            channelId={channelId}
                                            value={dest.entityId}
                                            onChange={(id) => setDestinationEntity(dest.id, id)}
                                            label="Page"
                                        />
                                    </div>
                                    {destinations.length > 1 && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon-sm"
                                            onClick={() => removeDestination(dest.id)}
                                            aria-label="Remove destination"
                                        >
                                            <X className="size-3.5" />
                                        </Button>
                                    )}
                                </div>
                            ))}
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={addDestination}
                                disabled={isRunning || destTemplateFile === null}
                            >
                                <Plus className="size-3.5" />
                                Add destination
                            </Button>
                        </div>
                    </div>

                    {/* Region scaffold (empty shells from template) */}
                    <div className="min-h-0 flex-1 overflow-y-auto p-4">
                        {!destTemplateFile && (
                            <p className="py-8 text-center text-sm text-muted-foreground">
                                Select a destination template to see its regions.
                            </p>
                        )}
                        {destTemplateFile && emptyDraftRegions.length === 0 && (
                            <p className="py-8 text-center text-sm text-muted-foreground">
                                Loading regions…
                            </p>
                        )}
                        {emptyDraftRegions.length > 0 && (
                            <div className="flex flex-col gap-3">
                                <p className="text-xs text-muted-foreground">
                                    Regions shown reflect the template layout. Source content will be
                                    copied to each destination page as-is.
                                </p>
                                {emptyDraftRegions.map((dr) => (
                                    <div key={dr.regionName} className="flex flex-col gap-1.5">
                                        <p className="font-mono text-xs font-medium text-muted-foreground">
                                            {dr.regionName}
                                        </p>
                                        <DroppableRegion
                                            regionName={dr.regionName}
                                            draftItems={dr.items}
                                            onRemove={() => {}}
                                            onDuplicate={() => {}}
                                            onChangeLayoutColumns={() => {}}
                                        />
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Action bar */}
                    <div className="flex shrink-0 flex-col gap-2 border-t border-border bg-background px-4 py-3">

                        {/* Progress list */}
                        {progress.length > 0 && (
                            <div className="flex flex-col gap-1 rounded-md border border-border p-2">
                                {progress.map((item, idx) => (
                                    <div key={idx} className="flex items-center gap-2 text-xs">
                                        {item.status === 'pending' && (
                                            <span className="size-3.5 rounded-full border border-muted-foreground/40" />
                                        )}
                                        {item.status === 'running' && (
                                            <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
                                        )}
                                        {item.status === 'success' && (
                                            <CheckCircle className="size-3.5 text-green-500" />
                                        )}
                                        {item.status === 'failed' && (
                                            <XCircle className="size-3.5 text-destructive" />
                                        )}
                                        <span className={item.status === 'failed' ? 'text-destructive' : ''}>
                                            {item.label}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        )}

                        <div className="flex flex-col gap-1.5">
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                Merge strategy
                            </p>
                            <RadioGroup
                                value={mergeStrategy}
                                onValueChange={(v) => setMergeStrategy(v as DuplicateRequest['mergeStrategy'])}
                                className="flex gap-4"
                                disabled={isRunning}
                            >
                                <div className="flex items-center gap-1.5">
                                    <RadioGroupItem value="overwrite" id="mp-ms-overwrite" />
                                    <Label htmlFor="mp-ms-overwrite" className="cursor-pointer text-xs">Overwrite</Label>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <RadioGroupItem value="merge" id="mp-ms-merge" />
                                    <Label htmlFor="mp-ms-merge" className="cursor-pointer text-xs">Append</Label>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <RadioGroupItem value="smart" id="mp-ms-smart" />
                                    <Label htmlFor="mp-ms-smart" className="cursor-pointer text-xs">Smart</Label>
                                </div>
                            </RadioGroup>
                        </div>

                        <div className="flex items-center justify-end">
                            <Button
                                size="sm"
                                onClick={handleSave}
                                disabled={!canSave || isSaving}
                            >
                                {isRunning ? <Loader2 className="animate-spin" /> : <ArrowRight />}
                                Save to {validDestinations.length || '…'} page{validDestinations.length !== 1 ? 's' : ''}
                            </Button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
