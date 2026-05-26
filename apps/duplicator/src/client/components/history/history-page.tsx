'use client';

import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useDuplicationHistory } from '@/hooks/use-duplication-history';
import { CheckCircle2, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Full-page audit trail of duplication attempts. Failed entries get a destructive
 * left-border accent so status is scannable without reading the icon.
 */
export function HistoryPage() {
    // Always fetch — this is the dedicated history route, not a lazy drawer.
    const { data, isLoading } = useDuplicationHistory(true);
    const entries = data?.data ?? [];

    return (
        <div className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto max-w-2xl">
                <div className="mb-6">
                    <h1 className="text-base font-semibold">History</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Audit trail of every duplication attempt with status and widget counts.
                    </p>
                </div>

                <div className="flex flex-col gap-3">
                    {isLoading && Array.from({ length: 8 }).map((_, i) => (
                        <Skeleton key={i} className="h-16 w-full rounded-lg" />
                    ))}

                    {!isLoading && entries.length === 0 && (
                        <p className="py-16 text-center text-sm text-muted-foreground">
                            No duplications yet.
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
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-medium">
                                        {entry.sourceTemplate}
                                        {entry.sourceEntity ? ` #${entry.sourceEntity}` : ''}
                                        {' → '}
                                        {entry.destEntity ? `#${entry.destEntity}` : 'new'}
                                    </p>
                                    <p className="mt-0.5 text-xs text-muted-foreground">
                                        {entry.widgetsCopied} widget{entry.widgetsCopied !== 1 ? 's' : ''} copied
                                        {' · '}
                                        {new Date(entry.createdAt).toLocaleDateString()}
                                    </p>
                                </div>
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
