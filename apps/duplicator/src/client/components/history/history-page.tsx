'use client';

import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useDuplicationHistory } from '@/hooks/use-duplication-history';
import { useAppShell } from '@/context/app-shell';
import { CheckCircle2, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { TEMPLATE_CONFIG } from '@/types';
import type { DuplicationLogEntry } from '@/hooks/use-duplication-history';

/**
 * Formats an entity as "Page Name (ID: #5)" with label, or "ID: #5" for pre-migration rows.
 * Returns null for singletons (no entityId).
 */
function formatEntity(label: string | null, id: string | null): string | null {
    if (!id) return null;
    return label ? `${label} (ID: #${id})` : `ID: #${id}`;
}

/**
 * Renders the history entry header: template type in small muted text on top,
 * then "Source Name (ID: #5) → Dest Name (ID: #7)" below.
 */
function EntryTitle({ entry }: { entry: DuplicationLogEntry }) {
    const isImport = entry.sourceTemplate === 'import';

    // For imports the template type comes from the destination (where the layout landed).
    const templateLabel = TEMPLATE_CONFIG[isImport ? entry.destTemplate : entry.sourceTemplate]?.label
        ?? (isImport ? 'Import' : entry.sourceTemplate);

    const source = isImport ? 'Import' : (formatEntity(entry.sourceLabel, entry.sourceEntity) ?? 'All pages');
    const dest = formatEntity(entry.destLabel, entry.destEntity ?? null) ?? 'new page';

    return (
        <div className="min-w-0 flex-1">
            <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                {templateLabel}
            </p>
            <p className="truncate text-sm font-medium">
                {source}
                {' → '}
                {dest}
            </p>
        </div>
    );
}

/**
 * Full-page audit trail scoped to the active channel. Failed entries get a destructive
 * left-border accent so status is scannable without reading the icon.
 */
export function HistoryPage() {
    const { channelId } = useAppShell();
    const { data, isLoading } = useDuplicationHistory(true, channelId);
    const entries = data?.data ?? [];

    return (
        <div className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto max-w-2xl">
                <div className="mb-6">
                    <h1 className="text-base font-semibold">History</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Duplication attempts for channel {channelId}.
                    </p>
                </div>

                <div className="flex flex-col gap-3">
                    {isLoading && Array.from({ length: 8 }).map((_, i) => (
                        <Skeleton key={i} className="h-16 w-full rounded-lg" />
                    ))}

                    {!isLoading && entries.length === 0 && (
                        <p className="py-16 text-center text-sm text-muted-foreground">
                            No duplications yet for this channel.
                        </p>
                    )}

                    {entries.map((entry) => (
                        <div
                            key={entry.id}
                            className={cn(
                                'rounded-lg border p-3',
                                entry.status === 'success'
                                    ? 'border-border'
                                    : 'border-destructive/40 bg-destructive/5',
                            )}
                        >
                            <div className="flex items-start justify-between gap-2">
                                <EntryTitle entry={entry} />
                                <div className="flex shrink-0 items-center gap-1">
                                    {entry.mode === 'selective' && (
                                        <Badge variant="outline" className="text-[10px]">Selective</Badge>
                                    )}
                                    <Badge
                                        variant={entry.status === 'success' ? 'outline' : 'destructive'}
                                        className="gap-1 text-[10px]"
                                    >
                                        {entry.status === 'success'
                                            ? <CheckCircle2 className="size-3" />
                                            : <XCircle className="size-3" />}
                                        {entry.status === 'success' ? 'Success' : 'Failed'}
                                    </Badge>
                                </div>
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">
                                {entry.widgetsCopied} widget{entry.widgetsCopied !== 1 ? 's' : ''} copied
                                {' · '}
                                {new Date(entry.createdAt).toLocaleDateString()}
                            </p>
                            {entry.errorMessage && (
                                <p className="mt-1.5 rounded bg-destructive/10 px-2 py-1 text-xs text-destructive">
                                    {entry.errorMessage}
                                </p>
                            )}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
