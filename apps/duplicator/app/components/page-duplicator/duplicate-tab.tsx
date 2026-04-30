'use client';

import { useState } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { EntitySelector } from './entity-selector';
import { NewPageForm, type NewPageData } from './new-page-form';
import { TemplateSelector } from './template-selector';
import { EMPTY_PAGE } from './destination-panel';
import { useDuplicate } from '@/hooks/use-duplicate';
import { buildPageSnapshotKey } from '@/hooks/use-page-snapshot';
import { useSWRConfig } from 'swr';
import { TEMPLATE_CONFIG } from '@/types';
import type { PlanInfo } from '@/types';

interface Props {
    channelId: number;
    plan: PlanInfo | undefined;
}

type MergeStrategy = 'overwrite' | 'merge' | 'smart';

/**
 * Simplified full-copy tab available to all plans. Uses a linear downward flow —
 * template → source entity → destination — rather than a two-panel layout.
 * Widget-level selection belongs to the Widget Editor tab.
 */
export function DuplicateTab({ channelId, plan }: Props) {
    const { mutate } = useSWRConfig();
    const { duplicate, isLoading } = useDuplicate();

    const [templateFile, setTemplateFile] = useState<string | null>(null);
    const [sourceEntityId, setSourceEntityId] = useState<string | null>(null);
    const [destMode, setDestMode] = useState<'existing' | 'new'>('existing');
    const [destEntityId, setDestEntityId] = useState<string | null>(null);
    const [newPageData, setNewPageData] = useState<NewPageData>(EMPTY_PAGE);
    const [mergeStrategy, setMergeStrategy] = useState<MergeStrategy>('overwrite');
    const [copySeo, setCopySeo] = useState(false);

    const templateConfig = templateFile ? TEMPLATE_CONFIG[templateFile] : null;
    // Singletons (home, contact-us) have exactly one page — no entity id needed.
    const isSingleton = templateConfig?.entityType === null;
    // "Create new" only applies to pages/page — catalog entities are managed externally.
    const canCreateNew = templateFile !== null && templateConfig?.entityType === 'page';
    // SEO copy only makes sense for pages/page (where entityId is a BC Content Pages id).
    const showSeoOption = templateFile === 'pages/page' && destMode === 'existing';

    // Destination mirrors the source template on this tab; cross-template belongs to Widget Editor.
    const destTemplateFile = templateFile;

    // Source is ready once a template is chosen and, for non-singletons, an entity is picked.
    const sourceValid = templateFile !== null && (isSingleton || sourceEntityId !== null);

    const destValid =
        destTemplateFile !== null &&
        (destMode === 'existing'
            ? isSingleton || destEntityId !== null
            : newPageData.name.trim() !== '' && newPageData.url.trim() !== '');

    const canCopy = sourceValid && destValid;
    const hitFreeLimit = plan?.tier === 'free' && (plan.remaining ?? 1) <= 0;

    const handleTemplateChange = (t: string) => {
        setTemplateFile(t);
        setSourceEntityId(null);
        setDestEntityId(null);
        setDestMode('existing');
    };

    const handleCopy = async () => {
        if (!templateFile || !destTemplateFile) return;
        if (hitFreeLimit) {
            toast.error("You've used all 5 free duplications. Upgrade to continue.");
            return;
        }

        const result = await duplicate({
            channelId,
            sourceTemplate: templateFile,
            destTemplate: destTemplateFile,
            sourceEntityId,
            destEntityId: destMode === 'existing' ? destEntityId : null,
            newPageData: destMode === 'new' ? newPageData : undefined,
            mode: 'full',
            mergeStrategy,
            ...(showSeoOption && copySeo && { copySeo: true }),
        });

        if (!result) {
            toast.error('Duplication failed', {
                description: 'Check that both source and destination pages exist.',
            });
            return;
        }

        toast.success('Page duplicated successfully!', {
            description: `Content copied to page #${result.destEntityId}.`,
        });

        const snapshotKey = buildPageSnapshotKey(channelId, destTemplateFile, result.destEntityId);
        setDestMode('existing');
        setDestEntityId(result.destEntityId);
        setNewPageData(EMPTY_PAGE);
        if (snapshotKey) await mutate(snapshotKey);
    };

    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {/* ── Scrollable form area ── */}
            <div className="min-h-0 flex-1 overflow-y-auto">
                <div className="mx-auto flex max-w-sm flex-col gap-6 px-6 py-8">

                    {/* Step 1 — Template */}
                    <TemplateSelector
                        id="dup-template-select"
                        value={templateFile}
                        onChange={handleTemplateChange}
                    />

                    {/* Step 2 — Source entity (non-singletons only) */}
                    {templateFile && !isSingleton && (
                        <EntitySelector
                            templateFile={templateFile}
                            channelId={channelId}
                            value={sourceEntityId}
                            onChange={setSourceEntityId}
                            label="Source page"
                        />
                    )}

                    {/* Step 3 — Destination (revealed once source is valid) */}
                    {sourceValid && (
                        <div className="flex flex-col gap-3">
                            <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                                Destination
                            </p>

                            {/* Existing / New page toggle — pages/page only */}
                            {canCreateNew && (
                                <RadioGroup
                                    value={destMode}
                                    onValueChange={(v) => {
                                        setDestMode(v as 'existing' | 'new');
                                        setDestEntityId(null);
                                    }}
                                    className="flex gap-4"
                                >
                                    <div className="flex items-center gap-1.5">
                                        <RadioGroupItem value="existing" id="dest-existing" />
                                        <Label htmlFor="dest-existing" className="cursor-pointer text-xs">
                                            Existing page
                                        </Label>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <RadioGroupItem value="new" id="dest-new" />
                                        <Label htmlFor="dest-new" className="cursor-pointer text-xs">
                                            New page
                                        </Label>
                                    </div>
                                </RadioGroup>
                            )}

                            {/* Existing entity picker (non-singletons in existing mode) */}
                            {destMode === 'existing' && !isSingleton && (
                                <EntitySelector
                                    templateFile={destTemplateFile}
                                    channelId={channelId}
                                    value={destEntityId}
                                    onChange={setDestEntityId}
                                    label="Destination page"
                                />
                            )}

                            {/* Singletons have exactly one page — no picker needed */}
                            {isSingleton && (
                                <p className="text-xs text-muted-foreground">
                                    This template has a single page per channel — it will receive the copied content.
                                </p>
                            )}

                            {/* New page form */}
                            {destMode === 'new' && (
                                <NewPageForm value={newPageData} onChange={setNewPageData} />
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* ── Action bar ── */}
            <div className="flex shrink-0 flex-col gap-3 border-t border-border bg-background px-4 py-3">
                {/* Merge strategy — overwrite / merge / smart */}
                <div className="flex flex-col gap-1.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Merge strategy
                    </p>
                    <RadioGroup
                        value={mergeStrategy}
                        onValueChange={(v) => setMergeStrategy(v as MergeStrategy)}
                        className="flex gap-4"
                        disabled={destMode === 'new'}
                    >
                        <div className="flex items-center gap-1.5">
                            <RadioGroupItem value="overwrite" id="ms-overwrite" />
                            <Label htmlFor="ms-overwrite" className="cursor-pointer text-xs">Overwrite</Label>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <RadioGroupItem value="merge" id="ms-merge" />
                            <Label htmlFor="ms-merge" className="cursor-pointer text-xs">Append</Label>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <RadioGroupItem value="smart" id="ms-smart" />
                            <Label htmlFor="ms-smart" className="cursor-pointer text-xs">Smart</Label>
                        </div>
                    </RadioGroup>
                </div>

                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        {/* SEO copy — pages/page existing destination only */}
                        {showSeoOption && (
                            <div className="flex items-center gap-1.5">
                                <Checkbox
                                    id="copy-seo"
                                    checked={copySeo}
                                    onCheckedChange={(c) => setCopySeo(Boolean(c))}
                                />
                                <Label htmlFor="copy-seo" className="cursor-pointer text-xs">
                                    Copy SEO fields
                                </Label>
                            </div>
                        )}

                        {plan?.tier === 'free' && plan.remaining !== undefined && (
                            <span className="text-xs text-muted-foreground">
                                {plan.remaining} duplication{plan.remaining !== 1 ? 's' : ''} remaining
                            </span>
                        )}
                    </div>

                    <Button
                        size="sm"
                        onClick={handleCopy}
                        disabled={!canCopy || isLoading || hitFreeLimit}
                    >
                        {isLoading ? <Loader2 className="animate-spin" /> : <ArrowRight />}
                        Duplicate
                    </Button>
                </div>
            </div>
        </div>
    );
}
