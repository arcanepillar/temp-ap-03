'use client';

import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useDuplicationHistory } from '@/hooks/use-duplication-history';
import { CheckCircle2, XCircle } from 'lucide-react';

/**
 * Full-page version of the duplication audit trail. Renders the same entries as the
 * history drawer but in a scrollable page rather than a sheet.
 */
export function HistoryPage() {
    // Always fetch — this is the dedicated history route, not a lazy drawer.
    const { data, isLoading } = useDuplicationHistory(true);
    const entries = data?.data ?? [];

    return (
        <div className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto max-w-2xl">
                <h2 className="mb-4 text-sm font-semibold">Duplication History</h2>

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
                        <div key={entry.id} className="rounded-lg border border-border p-3">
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
                                    {entry.status === 'success' ? (
                                        <CheckCircle2 className="size-4 text-green-500" />
                                    ) : (
                                        <XCircle className="size-4 text-destructive" />
                                    )}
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
