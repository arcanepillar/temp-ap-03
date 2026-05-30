'use client';

import { useState } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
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
import { useSessionInfo } from '@/hooks/use-session-info';
import { useSWRConfig } from 'swr';
import { TEMPLATE_CONFIG } from '@/types';
import type { PlanInfo } from '@/types';

interface Props {
    channelId: number;
    plan: PlanInfo | undefined;
}

type MergeStrategy = 'overwrite' | 'merge' | 'smart';

/** Small numbered step indicator rendered above each revealed form section. */
function StepLabel({ number, label }: { number: number; label: string }) {
    return (
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
            <span className="flex size-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground">
                {number}
            </span>
            {label}
        </div>
    );
}

/**
 * Simplified full-copy tab available to all plans. Uses a linear downward flow —
 * template → source entity → destination — rather than a two-panel layout.
 * Widget-level selection belongs to the Widget Editor tab.
 */
export function DuplicateTab({ channelId, plan }: Props) {
    const { mutate } = useSWRConfig();
    const { duplicate, isLoading } = useDuplicate();
    const { data: sessionInfo } = useSessionInfo();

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

    // Prevent copying a page onto itself — BC would execute the write but nothing would change.
    const isSelfCopy =
        !isSingleton &&
        destMode === 'existing' &&
        sourceEntityId !== null &&
        sourceEntityId === destEntityId;

    const canCopy = sourceValid && destValid && !isSelfCopy;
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

        // Build a direct Page Builder deep-link for standard content pages.
        // BC Page Builder does not support `?pageId=N` — it uses `?redirectIframeUrl=/slug/`
        // to open the editor at a specific page. Catalog entity types (categories, products,
        // brands) have no equivalent entry point so we only link for `pages/page` templates.
        const pageBuilderUrl = templateFile === 'pages/page' && sessionInfo?.storeHash && result.destPageUrl
            ? `https://store-${sessionInfo.storeHash}.mybigcommerce.com/manage/page-builder?channelId=${channelId}&redirectIframeUrl=${encodeURIComponent(result.destPageUrl)}`
            : null;

        toast.success('Page duplicated successfully!', {
            description: pageBuilderUrl ? (
                <span>
                    Content copied to page #{result.destEntityId}.{' '}
                    <a href={pageBuilderUrl} target="_blank" rel="noreferrer" className="underline">
                        Open Page Builder
                    </a>
                </span>
            ) : (
                `Content copied to page #${result.destEntityId}.`
            ),
        });

        if (result.seoFailed) {
            toast.warning('SEO fields could not be transferred.', {
                description: 'Widgets were copied successfully. Update SEO fields manually in Page Builder.',
            });
        }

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

                    {/* Proactive quota counter — always visible on free plan so merchants know their remaining usage */}
                    {plan?.tier === 'free' && plan.remaining !== undefined && (
                        <div className={cn(
                            'flex items-center gap-2 rounded-lg border px-3 py-2 text-xs',
                            plan.remaining <= 1
                                ? 'border-destructive/30 bg-destructive/10 text-destructive'
                                : 'border-border bg-muted/50 text-muted-foreground',
                        )}>
                            <span className="font-medium">{plan.remaining}</span>
                            {' of 5 free duplications remaining'}
                            {plan.remaining === 0 && (
                                <Button size="sm" variant="outline" className="ml-auto h-6 px-2 text-xs" asChild>
                                    <a href="/billing">Upgrade</a>
                                </Button>
                            )}
                        </div>
                    )}

                    {/* Step 1 — Template */}
                    <div className="flex flex-col gap-3">
                        <StepLabel number={1} label="Page type" />
                        <TemplateSelector
                            id="dup-template-select"
                            value={templateFile}
                            onChange={handleTemplateChange}
                        />
                    </div>

                    {/* Step 2 — Source entity (non-singletons only) */}
                    {templateFile && !isSingleton && (
                        <div className="flex flex-col gap-3">
                            <StepLabel number={2} label="Source page" />
                            <EntitySelector
                                templateFile={templateFile}
                                channelId={channelId}
                                value={sourceEntityId}
                                onChange={setSourceEntityId}
                                label="Source page"
                            />
                        </div>
                    )}

                    {/* Step 3 — Destination (revealed once source is valid) */}
                    {sourceValid && (
                        <div className="flex flex-col gap-3">
                            <StepLabel number={isSingleton ? 2 : 3} label="Destination" />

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
                                <>
                                    <EntitySelector
                                        templateFile={destTemplateFile}
                                        channelId={channelId}
                                        value={destEntityId}
                                        onChange={setDestEntityId}
                                        label="Destination page"
                                    />
                                    {isSelfCopy && (
                                        <p className="text-xs text-destructive">
                                            Source and destination cannot be the same page.
                                        </p>
                                    )}
                                </>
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
                {/* Merge strategy with descriptions */}
                <div className="flex flex-col gap-1.5">
                    <p className="text-xs font-medium text-muted-foreground">Merge strategy</p>
                    <RadioGroup
                        value={mergeStrategy}
                        onValueChange={(v) => setMergeStrategy(v as MergeStrategy)}
                        className="flex gap-4"
                        disabled={destMode === 'new'}
                    >
                        <div className="flex items-start gap-1.5">
                            <RadioGroupItem value="overwrite" id="ms-overwrite" className="mt-0.5" />
                            <div>
                                <Label htmlFor="ms-overwrite" className="cursor-pointer text-xs font-medium">Overwrite</Label>
                                <p className="text-[11px] text-muted-foreground leading-snug">Replace all destination widgets</p>
                            </div>
                        </div>
                        <div className="flex items-start gap-1.5">
                            <RadioGroupItem value="merge" id="ms-merge" className="mt-0.5" />
                            <div>
                                <Label htmlFor="ms-merge" className="cursor-pointer text-xs font-medium">Append</Label>
                                <p className="text-[11px] text-muted-foreground leading-snug">Add source widgets after existing ones</p>
                            </div>
                        </div>
                        <div className="flex items-start gap-1.5">
                            <RadioGroupItem value="smart" id="ms-smart" className="mt-0.5" />
                            <div>
                                <Label htmlFor="ms-smart" className="cursor-pointer text-xs font-medium">Smart</Label>
                                <p className="text-[11px] text-muted-foreground leading-snug">Overwrite matching regions, keep unique ones</p>
                            </div>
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
