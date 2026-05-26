'use client';

import { cn } from '@/lib/utils';
import type { FilteredSnapshot, Region, LayoutNode } from '@/types';

// ── Diff computation ──────────────────────────────────────────────────────────

type DiffStatus = 'same' | 'changed' | 'only-left' | 'only-right';

interface RegionDiff {
    name: string;
    status: DiffStatus;
    leftCount: number;
    rightCount: number;
}

/** Shallow widget counter that avoids importing the server-side duplication service. */
function widgetCount(region: Region): number {
    let n = 0;
    for (const child of region.children) {
        if (child.type === 'widget') {
            n++;
        } else {
            // layout node — count widgets inside each dropzone
            for (const dz of (child as LayoutNode).dropzones ?? []) {
                n += dz.widgets?.length ?? 0;
            }
        }
    }
    return n;
}

function computeDiff(left: Region[], right: Region[]): RegionDiff[] {
    const leftMap  = new Map(left.map((r)  => [r.name, r]));
    const rightMap = new Map(right.map((r) => [r.name, r]));
    const allNames = [...new Set([...leftMap.keys(), ...rightMap.keys()])];

    return allNames.map((name) => {
        const l = leftMap.get(name);
        const r = rightMap.get(name);
        const lc = l ? widgetCount(l) : 0;
        const rc = r ? widgetCount(r) : 0;

        let status: DiffStatus;
        if      (!r)      status = 'only-left';
        else if (!l)      status = 'only-right';
        else if (lc === rc) status = 'same';
        else              status = 'changed';

        return { name, status, leftCount: lc, rightCount: rc };
    });
}

// ── Styling ───────────────────────────────────────────────────────────────────

const STATUS_STYLES: Record<DiffStatus, string> = {
    same:       'border-border bg-card',
    changed:    'border-amber-400 bg-amber-50 dark:bg-amber-950/20',
    'only-left':  'border-red-400 bg-red-50 dark:bg-red-950/20',
    'only-right': 'border-blue-400 bg-blue-50 dark:bg-blue-950/20',
};

const STATUS_LABEL: Record<DiffStatus, string> = {
    same:        'Same',
    changed:     'Changed',
    'only-left':  'Only here',
    'only-right': 'Only here',
};

// ── Sub-components ────────────────────────────────────────────────────────────

interface RegionRowProps {
    diff: RegionDiff;
    side: 'left' | 'right';
}

function RegionRow({ diff, side }: RegionRowProps) {
    const absent = (side === 'left' && diff.status === 'only-right')
                || (side === 'right' && diff.status === 'only-left');

    const count = side === 'left' ? diff.leftCount : diff.rightCount;

    if (absent) {
        return (
            <div className="rounded-lg border border-dashed border-border px-3 py-2 opacity-30">
                <p className="text-xs text-muted-foreground">—</p>
            </div>
        );
    }

    return (
        <div className={cn('rounded-lg border px-3 py-2', STATUS_STYLES[diff.status])}>
            <div className="flex items-center justify-between gap-2">
                <p className="truncate text-xs font-medium">{diff.name}</p>
                <span className="shrink-0 text-[10px] text-muted-foreground">
                    {count} widget{count !== 1 ? 's' : ''}
                </span>
            </div>
            {diff.status !== 'same' && (
                <p className="mt-0.5 text-[10px] text-muted-foreground">
                    {STATUS_LABEL[diff.status]}
                    {diff.status === 'changed' && ` · ${diff.leftCount} → ${diff.rightCount}`}
                </p>
            )}
        </div>
    );
}

// ── Diff summary ──────────────────────────────────────────────────────────────

interface SummaryProps {
    diffs: RegionDiff[];
}

function DiffSummary({ diffs }: SummaryProps) {
    const same    = diffs.filter((d) => d.status === 'same').length;
    const changed = diffs.filter((d) => d.status === 'changed').length;
    const onlyLeft  = diffs.filter((d) => d.status === 'only-left').length;
    const onlyRight = diffs.filter((d) => d.status === 'only-right').length;

    if (diffs.length === 0) return null;

    const parts: string[] = [];
    if (same > 0)      parts.push(`${same} identical`);
    if (changed > 0)   parts.push(`${changed} changed`);
    if (onlyLeft > 0)  parts.push(`${onlyLeft} only in A`);
    if (onlyRight > 0) parts.push(`${onlyRight} only in B`);

    return (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2">
            {changed === 0 && onlyLeft === 0 && onlyRight === 0
                ? <p className="text-xs text-green-600 dark:text-green-400 font-medium">Pages are identical</p>
                : <p className="text-xs text-muted-foreground">{parts.join(' · ')}</p>
            }
        </div>
    );
}

// ── Public component ──────────────────────────────────────────────────────────

interface Props {
    leftSnapshot:  FilteredSnapshot | undefined;
    rightSnapshot: FilteredSnapshot | undefined;
    leftLabel:  string;
    rightLabel: string;
}

/**
 * Side-by-side region diff. Both columns share the same ordered region name list
 * so matching regions sit at the same vertical position. Absent regions render as
 * a dashed placeholder to preserve alignment. Color codes communicate diff status.
 */
export function DiffView({ leftSnapshot, rightSnapshot, leftLabel, rightLabel }: Props) {
    const leftRegions  = leftSnapshot?.regions  ?? [];
    const rightRegions = rightSnapshot?.regions ?? [];

    if (!leftSnapshot && !rightSnapshot) return null;

    const diffs = computeDiff(leftRegions, rightRegions);

    return (
        <div className="flex flex-col gap-3">
            <DiffSummary diffs={diffs} />

            {diffs.length === 0 && (leftSnapshot || rightSnapshot) && (
                <p className="py-6 text-center text-sm text-muted-foreground">
                    No widget regions found on either page.
                </p>
            )}

            {diffs.length > 0 && (
                <div className="grid grid-cols-2 gap-3">
                    {/* Column headers */}
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {leftLabel}
                    </p>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {rightLabel}
                    </p>

                    {/* Region rows — left and right interleaved so the grid aligns them */}
                    {diffs.map((diff) => (
                        <>
                            <RegionRow key={`l-${diff.name}`} diff={diff} side="left" />
                            <RegionRow key={`r-${diff.name}`} diff={diff} side="right" />
                        </>
                    ))}
                </div>
            )}
        </div>
    );
}
