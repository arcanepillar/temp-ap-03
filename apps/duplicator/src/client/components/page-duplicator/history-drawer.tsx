'use client';

import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useDuplicationHistory } from '@/hooks/use-duplication-history';
import { CheckCircle2, XCircle } from 'lucide-react';

interface Props {
    isOpen: boolean;
    onClose: () => void;
}

/**
 * Lazy-loaded duplication audit trail shown for Starter and Pro plans.
 */
export function HistoryDrawer({ isOpen, onClose }: Props) {
    const { data, isLoading } = useDuplicationHistory(isOpen);
    const entries = data?.data ?? [];

    return (
        <Sheet open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
            <SheetContent className="w-96 overflow-y-auto">
                <SheetHeader>
                    <SheetTitle>Duplication History</SheetTitle>
                </SheetHeader>

                <div className="mt-4 flex flex-col gap-3">
                    {isLoading && Array.from({ length: 5 }).map((_, i) => (
                        <Skeleton key={i} className="h-16 w-full rounded-lg" />
                    ))}

                    {!isLoading && entries.length === 0 && (
                        <p className="py-8 text-center text-sm text-muted-foreground">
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
            </SheetContent>
        </Sheet>
    );
}
