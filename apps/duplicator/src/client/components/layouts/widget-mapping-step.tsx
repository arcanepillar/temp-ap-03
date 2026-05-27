'use client';

import { useState } from 'react';
import { AlertTriangle, ArrowRight, Info, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { MappedWidget, WidgetMappingDecision } from '@/lib/services/widget-mapping';
import type { BCWidgetTemplate } from '@/lib/services/bigcommerce-content';

interface Props {
    widgets: MappedWidget[];
    destTemplates: BCWidgetTemplate[];
    isLoadingTemplates: boolean;
    onApply: (decisions: WidgetMappingDecision[]) => void;
    onCancel: () => void;
}

/**
 * Shown during cross-channel/cross-store import so the user can review and confirm
 * widget UUID remapping. All distinct widget types from the source are listed —
 * auto-resolved ones (matched by name) are pre-selected, unresolved ones get a
 * searchable combobox to find a replacement in the destination channel.
 *
 * Each row = one distinct widget type. The decision applies to every occurrence
 * of that type across all regions.
 */
export function WidgetMappingStep({
    widgets,
    destTemplates,
    isLoadingTemplates,
    onApply,
    onCancel,
}: Props) {
    // Seed initial decisions from auto-resolution: pre-fill destUuid where available.
    const [decisions, setDecisions] = useState<Record<string, string>>(() =>
        Object.fromEntries(
            widgets.map((w) => [w.widgetName, w.destUuid ?? '__skip__']),
        ),
    );
    // Per-row search query for unresolved widgets.
    const [searchQueries, setSearchQueries] = useState<Record<string, string>>({});
    const [openDropdown, setOpenDropdown] = useState<string | null>(null);

    function setDecision(widgetName: string, value: string) {
        setDecisions((prev) => ({ ...prev, [widgetName]: value }));
        setOpenDropdown(null);
        setSearchQueries((prev) => ({ ...prev, [widgetName]: '' }));
    }

    function setSearch(widgetName: string, value: string) {
        setSearchQueries((prev) => ({ ...prev, [widgetName]: value }));
        setOpenDropdown(widgetName);
    }

    function handleApply() {
        const result: WidgetMappingDecision[] = widgets.map((w) => ({
            widgetName: w.widgetName,
            destUuid: decisions[w.widgetName] === '__skip__'
                ? null
                : (decisions[w.widgetName] ?? null),
        }));
        onApply(result);
    }

    const unresolvedCount = widgets.filter((w) => !w.autoResolved).length;

    if (isLoadingTemplates) {
        return (
            <div className="flex flex-col gap-2">
                <Skeleton className="h-5 w-3/4 rounded" />
                <Skeleton className="h-9 w-full rounded" />
                <Skeleton className="h-9 w-full rounded" />
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-3">
            {unresolvedCount > 0 ? (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 dark:border-amber-800/40 dark:bg-amber-900/20">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <p className="text-xs text-amber-800 dark:text-amber-300">
                        {unresolvedCount} widget type{unresolvedCount !== 1 ? 's' : ''} could not be automatically matched.
                        Search for a replacement or skip to remove.
                    </p>
                </div>
            ) : (
                <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
                    <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <p className="text-xs text-muted-foreground">
                        All widgets matched automatically. Review and confirm, or adjust any mapping before importing.
                    </p>
                </div>
            )}

            <div className="flex flex-col gap-1.5">
                {/* Header row */}
                <div className="grid grid-cols-2 gap-2 px-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Source widget</p>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Map to</p>
                </div>

                {widgets.map((w) => {
                    const currentValue = decisions[w.widgetName] ?? '__skip__';
                    const currentTemplate = destTemplates.find((t) => t.uuid === currentValue);
                    const query = searchQueries[w.widgetName] ?? '';
                    const isOpen = openDropdown === w.widgetName;

                    const filtered = query.length > 0
                        ? destTemplates.filter((t) => t.name.toLowerCase().includes(query.toLowerCase()))
                        : destTemplates;

                    return (
                        <div
                            key={w.widgetName}
                            className="grid grid-cols-2 items-start gap-2 rounded-lg border border-border bg-background px-3 py-2"
                        >
                            {/* Left: source widget info */}
                            <div className="min-w-0 pt-0.5">
                                <p className="truncate text-xs font-medium">{w.widgetName}</p>
                                <p className="truncate font-mono text-[10px] text-muted-foreground">{w.originalUuid.slice(0, 8)}…</p>
                            </div>

                            {/* Right: searchable combobox */}
                            <div className="relative min-w-0">
                                {/* Selected value display / search input */}
                                <div className="flex h-7 items-center rounded border border-border bg-background px-2 gap-1 focus-within:ring-1 focus-within:ring-ring">
                                    <Search className="size-3 shrink-0 text-muted-foreground" />
                                    <input
                                        className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground"
                                        placeholder={currentValue === '__skip__' ? 'Skip (remove widget)' : (currentTemplate?.name ?? 'Search…')}
                                        value={isOpen ? query : ''}
                                        onFocus={() => {
                                            setOpenDropdown(w.widgetName);
                                            setSearchQueries((prev) => ({ ...prev, [w.widgetName]: '' }));
                                        }}
                                        onChange={(e) => setSearch(w.widgetName, e.target.value)}
                                    />
                                    {currentValue !== '__skip__' && !isOpen && (
                                        <button
                                            type="button"
                                            className="shrink-0 text-muted-foreground hover:text-foreground"
                                            onClick={() => setDecision(w.widgetName, '__skip__')}
                                            aria-label="Clear selection"
                                        >
                                            <X className="size-3" />
                                        </button>
                                    )}
                                </div>

                                {/* Dropdown list */}
                                {isOpen && (
                                    <div className="absolute left-0 right-0 top-full z-10 mt-0.5 max-h-40 overflow-y-auto rounded border border-border bg-popover shadow-md">
                                        <button
                                            type="button"
                                            className="w-full px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-muted"
                                            onMouseDown={() => setDecision(w.widgetName, '__skip__')}
                                        >
                                            Skip (remove widget)
                                        </button>
                                        {filtered.length === 0 ? (
                                            <p className="px-2 py-1.5 text-xs text-muted-foreground">No matches</p>
                                        ) : (
                                            filtered.map((t) => (
                                                <button
                                                    key={t.uuid}
                                                    type="button"
                                                    className="w-full px-2 py-1.5 text-left text-xs hover:bg-muted"
                                                    onMouseDown={() => setDecision(w.widgetName, t.uuid)}
                                                >
                                                    {t.name}
                                                </button>
                                            ))
                                        )}
                                    </div>
                                )}

                                {/* Click-outside to close */}
                                {isOpen && (
                                    <div
                                        className="fixed inset-0 z-9"
                                        onMouseDown={() => setOpenDropdown(null)}
                                    />
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>

            <div className="flex gap-2">
                <Button variant="outline" onClick={onCancel} className="flex-1">
                    Cancel
                </Button>
                <Button onClick={handleApply} className="flex-1">
                    <ArrowRight className="size-4" />
                    Continue
                </Button>
            </div>
        </div>
    );
}
