'use client';

import { useState } from 'react';
import { RotateCcw, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { TEMPLATE_CONFIG } from '@/types';
import type { RestorePointEntry } from '@/hooks/use-restore-points';

interface Props {
    point: RestorePointEntry;
    onRestored: () => void;
}

/**
 * Displays a single restore point with a one-click restore action.
 * Calls POST /api/restore/:id/apply and lets the parent revalidate the list.
 */
export function RestorePointCard({ point, onRestored }: Props) {
    const [restoring, setRestoring] = useState(false);

    const rawLabel = TEMPLATE_CONFIG[point.templateFile]?.label ?? point.templateFile;
    // Restore always refers to a single page, so drop the plural suffix.
    const templateLabel = rawLabel.replace(/Pages$/, 'Page').replace(/Posts$/, 'Post');
    const date = new Date(point.createdAt).toLocaleString();
    const triggerLabel = point.trigger === 'pre_duplicate' ? 'Before copy' : 'Manual';

    async function handleRestore() {
        setRestoring(true);
        try {
            const res = await fetch(`/api/restore/${point.id}/apply`, { method: 'POST' });
            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                throw new Error(body.error ?? `Server error ${res.status}`);
            }
            toast.success('Page restored successfully.');
            onRestored();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Restore failed.');
        } finally {
            setRestoring(false);
        }
    }

    const entityLine = point.pageLabel
        ? `${point.pageLabel} (ID: #${point.entityId})`
        : point.entityId
            ? `ID: #${point.entityId}`
            : null;

    return (
        <div className="flex items-start justify-between gap-4 rounded-lg border border-border p-3">
            <div className="min-w-0 flex-1">
                <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    {templateLabel}
                </p>
                <p className="truncate text-sm font-medium">
                    {entityLine ?? 'All pages'}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                    {point.widgetCount} widget{point.widgetCount !== 1 ? 's' : ''}
                    {' · '}
                    {date}
                </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
                <Badge variant="outline" className="text-[10px]">{triggerLabel}</Badge>
                <Button
                    size="sm"
                    variant="outline"
                    onClick={handleRestore}
                    disabled={restoring}
                >
                    {restoring
                        ? <Loader2 className="size-3.5 animate-spin" />
                        : <RotateCcw className="size-3.5" />
                    }
                    Restore
                </Button>
            </div>
        </div>
    );
}
