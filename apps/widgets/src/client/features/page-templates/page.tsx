'use client';

import { useState } from 'react';
import { Lock, BookTemplate, CheckCircle2, Circle, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { usePageTemplates, usePageTemplateMutations, type PageTemplateWithState } from '@/hooks/use-page-templates';
import { useSession } from '@/context/session';
import { useRouter } from '@/lib/navigation';
import { useAppShell } from '@/context/app-shell';
import Link from '@/lib/navigation';
import ApplyModal from './apply-modal';

/**
 * Merchant-facing page template browser.
 *
 * Shows admin-curated page templates as cards. Each card lists required widget
 * template dependencies with their enable state. Pro+ merchants can bulk-enable
 * dependencies and then apply the template to a page. Free/Starter merchants see
 * an upgrade prompt.
 */
export default function PageTemplatesPage() {
    const { data: templates, isLoading, error } = usePageTemplates();
    const { apply, bulkEnable } = usePageTemplateMutations();
    const { withContext } = useSession();
    const { channelId } = useAppShell();
    const router = useRouter();

    const [applyTarget, setApplyTarget] = useState<PageTemplateWithState | null>(null);
    const [enablingId, setEnablingId] = useState<number | null>(null);

    const templateList = Array.isArray(templates) ? templates : [];

    const goToBilling = () => {
        const nav = withContext('/billing');
        const qs = nav.query ? '?' + new URLSearchParams(nav.query).toString() : '';
        router.push(nav.pathname + qs);
    };

    const handleBulkEnable = async (template: PageTemplateWithState) => {
        if (!channelId) return;
        setEnablingId(template.id);
        try {
            await bulkEnable(template.id, channelId);
            toast.success('Widget templates enabled.');
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to enable widget templates.');
        } finally {
            setEnablingId(null);
        }
    };

    return (
        <div className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto max-w-2xl">
                <div className="mb-6">
                    <h1 className="text-base font-semibold">Page Templates</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Apply a curated page snapshot to a new or existing page in one click.
                    </p>
                </div>

                {isLoading && (
                    <div className="grid gap-4 sm:grid-cols-2">
                        {[...Array(4)].map((_, i) => (
                            <Skeleton key={i} className="h-56 w-full rounded-xl" />
                        ))}
                    </div>
                )}

                {error && (
                    <p className="text-sm text-destructive">Failed to load page templates.</p>
                )}

                {!isLoading && !error && templateList.length === 0 && (
                    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border p-12 text-center">
                        <BookTemplate className="size-8 text-muted-foreground/40" />
                        <div>
                            <p className="text-sm font-medium">No page templates yet</p>
                            <p className="mt-1 text-sm text-muted-foreground">
                                Page templates are curated by the Arcane &amp; Pillar team. Check back soon.
                            </p>
                        </div>
                    </div>
                )}

                {!isLoading && !error && templateList.length > 0 && (
                    <div className="grid gap-4 sm:grid-cols-2">
                        {templateList.map((template) => (
                            <PageTemplateCard
                                key={template.id}
                                template={template}
                                enabling={enablingId === template.id}
                                onApply={() => setApplyTarget(template)}
                                onBulkEnable={() => handleBulkEnable(template)}
                                onUpgrade={goToBilling}
                            />
                        ))}
                    </div>
                )}
            </div>

            <ApplyModal
                template={applyTarget}
                onClose={() => setApplyTarget(null)}
                onApplied={() => setApplyTarget(null)}
                apply={apply}
            />
        </div>
    );
}

interface CardProps {
    template: PageTemplateWithState;
    enabling: boolean;
    onApply: () => void;
    onBulkEnable: () => void;
    onUpgrade: () => void;
}

/**
 * Single page template card.
 * Shows thumbnail, name, description, dependency chips, and context-appropriate action button.
 */
function PageTemplateCard({ template, enabling, onApply, onBulkEnable, onUpgrade }: CardProps) {
    const allDepsEnabled = template.dependencies.every((d) => d.enabled);
    const hasDeps = template.dependencies.length > 0;
    const canApply = allDepsEnabled || !hasDeps;

    return (
        <div className="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
            {template.thumbnailUrl ? (
                <img
                    src={template.thumbnailUrl}
                    alt={template.name}
                    className="h-36 w-full object-cover"
                />
            ) : (
                <div className="flex h-36 w-full items-center justify-center bg-muted">
                    <BookTemplate className="size-8 text-muted-foreground/30" />
                </div>
            )}

            <div className="flex flex-1 flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium leading-snug">{template.name}</p>
                    {template.locked && (
                        <Badge variant="secondary" className="shrink-0 gap-1 text-xs">
                            <Lock className="size-2.5" />
                            Pro+
                        </Badge>
                    )}
                </div>

                {template.description && (
                    <p className="text-xs text-muted-foreground leading-relaxed">
                        {template.description}
                    </p>
                )}

                {/* Dependency chips — show enable state at a glance */}
                {hasDeps && (
                    <div className="flex flex-wrap gap-1.5">
                        {template.dependencies.map((dep) => (
                            <span
                                key={dep.id}
                                className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium"
                                title={dep.enabled ? 'Enabled' : 'Not enabled — required before applying'}
                            >
                                {dep.enabled
                                    ? <CheckCircle2 className="size-2.5 text-green-500 shrink-0" />
                                    : <Circle className="size-2.5 text-amber-500 shrink-0" />}
                                {dep.widgetTemplate.name}
                            </span>
                        ))}
                    </div>
                )}

                <div className="mt-auto flex flex-col gap-2">
                    {template.locked ? (
                        <Button size="sm" variant="outline" className="w-full gap-1.5" onClick={onUpgrade}>
                            <Zap className="size-3.5" />
                            Upgrade to apply
                        </Button>
                    ) : (
                        <>
                            {!canApply && (
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="w-full"
                                    onClick={onBulkEnable}
                                    disabled={enabling}
                                >
                                    {enabling ? 'Enabling…' : 'Enable required widgets'}
                                </Button>
                            )}
                            <Button
                                size="sm"
                                className="w-full"
                                onClick={onApply}
                                disabled={!canApply}
                            >
                                Apply to page
                            </Button>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
