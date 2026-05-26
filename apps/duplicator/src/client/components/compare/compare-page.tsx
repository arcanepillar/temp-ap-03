'use client';

import { useState } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { TemplateSelector } from '@/src/client/components/page-duplicator/template-selector';
import { EntitySelector } from '@/src/client/components/page-duplicator/entity-selector';
import { useAppShell } from '@/context/app-shell';
import { usePageSnapshot, buildPageSnapshotKey } from '@/hooks/use-page-snapshot';
import { useDuplicate } from '@/hooks/use-duplicate';
import { useSWRConfig } from 'swr';
import { TEMPLATE_CONFIG } from '@/types';
import { DiffView } from './diff-view';

/**
 * Selector + snapshot column. Each side manages its own template/entity state
 * independently so changing one side doesn't reset the other.
 */
interface SelectorColumnProps {
    label: string;
    channelId: number;
    templateFile: string | null;
    entityId: string | null;
    onTemplateChange: (t: string) => void;
    onEntityChange: (id: string | null) => void;
    isLoading: boolean;
}

function SelectorColumn({
    label, channelId, templateFile, entityId,
    onTemplateChange, onEntityChange, isLoading,
}: SelectorColumnProps) {
    return (
        <div className="flex flex-col gap-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                {label}
            </p>
            <TemplateSelector
                value={templateFile}
                onChange={(v) => { onTemplateChange(v); onEntityChange(null); }}
                id={`${label.toLowerCase().replace(/\s/g, '-')}-template`}
            />
            <EntitySelector
                templateFile={templateFile}
                channelId={channelId}
                value={entityId}
                onChange={onEntityChange}
            />
            {isLoading && (
                <div className="flex flex-col gap-1.5 pt-1">
                    <Skeleton className="h-8 w-full rounded-lg" />
                    <Skeleton className="h-16 w-full rounded-lg" />
                </div>
            )}
        </div>
    );
}

// ── Compare page ──────────────────────────────────────────────────────────────

/**
 * Loads both page snapshots and passes them to the diff view. The copy action
 * duplicates the left page's full layout onto the right page so merchants can
 * preview before committing.
 */
export function ComparePage() {
    const { channelId } = useAppShell();
    const { mutate } = useSWRConfig();
    const { duplicate, isLoading: copying } = useDuplicate();

    const [leftTemplate,  setLeftTemplate]  = useState<string | null>(null);
    const [leftEntity,    setLeftEntity]    = useState<string | null>(null);
    const [rightTemplate, setRightTemplate] = useState<string | null>(null);
    const [rightEntity,   setRightEntity]   = useState<string | null>(null);

    const { data: leftSnapshot,  isLoading: leftLoading  } = usePageSnapshot(channelId, leftTemplate,  leftEntity);
    const { data: rightSnapshot, isLoading: rightLoading } = usePageSnapshot(channelId, rightTemplate, rightEntity);

    const leftNeedsEntity  = leftTemplate  ? TEMPLATE_CONFIG[leftTemplate]?.entityType  !== null : false;
    const rightNeedsEntity = rightTemplate ? TEMPLATE_CONFIG[rightTemplate]?.entityType !== null : false;

    const leftReady  = leftTemplate  !== null && (!leftNeedsEntity  || leftEntity  !== null);
    const rightReady = rightTemplate !== null && (!rightNeedsEntity || rightEntity !== null);
    const canCopy    = leftReady && rightReady;

    async function handleCopy() {
        if (!leftTemplate || !rightTemplate) return;

        const result = await duplicate({
            channelId,
            sourceTemplate: leftTemplate,
            sourceEntityId: leftEntity,
            destTemplate: rightTemplate,
            destEntityId: rightEntity,
            mode: 'full',
            mergeStrategy: 'overwrite',
        });

        if (result) {
            toast.success('Page A copied to Page B.');
            // Revalidate the right-side snapshot so the diff updates immediately.
            await mutate(buildPageSnapshotKey(channelId, rightTemplate, rightEntity));
        } else {
            toast.error('Copy failed.');
        }
    }

    return (
        <div className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto max-w-3xl space-y-6">
                {/* Selectors */}
                <div className="grid grid-cols-2 gap-6">
                    <SelectorColumn
                        label="Page A"
                        channelId={channelId}
                        templateFile={leftTemplate}
                        entityId={leftEntity}
                        onTemplateChange={setLeftTemplate}
                        onEntityChange={setLeftEntity}
                        isLoading={leftLoading}
                    />
                    <SelectorColumn
                        label="Page B"
                        channelId={channelId}
                        templateFile={rightTemplate}
                        entityId={rightEntity}
                        onTemplateChange={setRightTemplate}
                        onEntityChange={setRightEntity}
                        isLoading={rightLoading}
                    />
                </div>

                {/* Diff */}
                {(leftSnapshot || rightSnapshot) && (
                    <DiffView
                        leftSnapshot={leftSnapshot}
                        rightSnapshot={rightSnapshot}
                        leftLabel="Page A"
                        rightLabel="Page B"
                    />
                )}

                {/* Copy action — shown once both sides are selected */}
                {canCopy && (
                    <div className="flex justify-end border-t border-border pt-4">
                        <Button onClick={handleCopy} disabled={copying}>
                            {copying
                                ? <Loader2 className="size-4 animate-spin" />
                                : <ArrowRight className="size-4" />
                            }
                            {copying ? 'Copying…' : 'Copy A → B'}
                        </Button>
                    </div>
                )}
            </div>
        </div>
    );
}
