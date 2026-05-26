'use client';

import { RegionCard } from './region-card';
import { GlobalRegionBadge } from './global-region-badge';
import { Skeleton } from '@/components/ui/skeleton';
import type { FilteredSnapshot } from '@/types';

interface Props {
    snapshot: FilteredSnapshot | undefined;
    isLoading: boolean;
    showCheckbox?: boolean;
    showDragHandle?: boolean;
    checkedWidgets?: Set<string>;
    onWidgetCheckedChange?: (widgetUuid: string, checked: boolean) => void;
    emptyMessage?: string;
}

/**
 * Read-only snapshot renderer shared by the source and destination panels on lower tiers.
 */
export function RegionTree({
    snapshot,
    isLoading,
    showCheckbox,
    showDragHandle,
    checkedWidgets,
    onWidgetCheckedChange,
    emptyMessage = 'Select a page to view its content.',
}: Props) {
    if (isLoading) {
        return (
            <div className="flex flex-col gap-2">
                <Skeleton className="h-10 w-full rounded-lg" />
                <Skeleton className="h-24 w-full rounded-lg" />
                <Skeleton className="h-16 w-full rounded-lg" />
            </div>
        );
    }

    if (!snapshot) {
        return (
            <p className="py-8 text-center text-sm text-muted-foreground">{emptyMessage}</p>
        );
    }

    const hasContent = snapshot.regions.length > 0 || snapshot.globalRegions.length > 0;

    if (!hasContent) {
        return (
            <p className="py-8 text-center text-sm text-muted-foreground">
                This page has no widget content.
            </p>
        );
    }

    return (
        <div className="flex flex-col gap-2">
            {snapshot.regions.map((region) => (
                <RegionCard
                    key={region.name}
                    region={region}
                    showCheckbox={showCheckbox}
                    showDragHandle={showDragHandle}
                    checkedWidgets={checkedWidgets}
                    onWidgetCheckedChange={onWidgetCheckedChange}
                />
            ))}

            {snapshot.globalRegions.length > 0 && (
                <div className="flex flex-col gap-1.5 pt-1">
                    {snapshot.globalRegions.map((name) => (
                        <GlobalRegionBadge key={name} name={name} />
                    ))}
                </div>
            )}
        </div>
    );
}
