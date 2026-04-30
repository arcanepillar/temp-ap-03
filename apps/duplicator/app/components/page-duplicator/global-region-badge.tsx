'use client';

import { Lock } from 'lucide-react';

interface Props {
    name: string;
}

/**
 * Marks `--global` regions that are visible in the snapshot but intentionally excluded
 * from duplication payloads.
 */
export function GlobalRegionBadge({ name }: Props) {
    return (
        <div className="flex items-center gap-1.5 rounded-md border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
            <Lock className="size-3 shrink-0" />
            <span className="font-mono">{name}</span>
            <span className="ml-auto">Global — not copied</span>
        </div>
    );
}
