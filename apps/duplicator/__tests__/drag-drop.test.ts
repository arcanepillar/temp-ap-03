// @vitest-environment jsdom
/**
 * Coverage for the useDragDrop hook — the core dnd-kit multi-container integration
 * for the destination widget editor. dnd-kit's sensor/DOM wiring is mocked so the
 * handler logic can be exercised without pointer events.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { DragEndEvent, DragOverEvent, DragStartEvent } from '@dnd-kit/core';

vi.mock('@dnd-kit/core', () => ({
    PointerSensor: class {},
    useSensor: vi.fn(() => ({})),
    useSensors: vi.fn((...sensors: unknown[]) => sensors),
}));

import { useDragDrop } from '@/hooks/use-drag-drop';
import type { DraftRegion, DraftWidget, WidgetNode } from '@/types';
import { DEST_REGION_PREFIX, DRAFT_ID_PREFIX, SRC_ID_PREFIX } from '@/types';

type SetDestinationDraftRegions = (
    update: DraftRegion[] | ((prev: DraftRegion[]) => DraftRegion[]),
) => void;

// ── Fixtures ──────────────────────────────────────────────────────────────────

const BASE_WIDGET: WidgetNode = {
    type: 'widget',
    widget_template_uuid: 'tpl-uuid',
    name: 'Test Widget',
    configuration: {},
};

function makeDraftWidget(id: string, extra: Partial<DraftWidget> = {}): DraftWidget {
    return {
        kind: 'widget',
        draftId: `${DRAFT_ID_PREFIX}${id}`,
        isNew: false,
        widget: { ...BASE_WIDGET, name: id },
        ...extra,
    };
}

function makeRegion(name: string, ...items: DraftWidget[]): DraftRegion {
    return { regionName: name, items };
}

// Minimal drag event factories — dnd-kit event fields we actually use in the hook.
function makeDragEnd(
    activeId: string,
    overId: string | null,
    overType?: string,
    overRegionName?: string,
    overDraftId?: string,
    activeData?: Record<string, unknown>,
) {
    return {
        active: { id: activeId, data: { current: activeData } },
        over: overId == null ? null : {
            id: overId,
            data: {
                current: overType
                    ? { type: overType, regionName: overRegionName, draftId: overDraftId }
                    : undefined,
            },
        },
    } as unknown as DragEndEvent;
}

function makeDragOver(
    activeId: string,
    overId: string,
    overType: string,
    overRegionName: string,
    overDraftId?: string,
) {
    return {
        active: { id: activeId, data: { current: undefined } },
        over: {
            id: overId,
            data: { current: { type: overType, regionName: overRegionName, draftId: overDraftId } },
        },
    } as unknown as DragOverEvent;
}

function makeDragStart(activeId: string, activeData?: Record<string, unknown>) {
    return {
        active: { id: activeId, data: { current: activeData } },
    } as unknown as DragStartEvent;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('useDragDrop', () => {
    let setDestMock: ReturnType<typeof vi.fn<SetDestinationDraftRegions>>;

    beforeEach(() => {
        setDestMock = vi.fn<SetDestinationDraftRegions>();
    });

    // ── handleDragStart ───────────────────────────────────────────────────────

    describe('handleDragStart', () => {
        it('sets activeDragData for a source widget', () => {
            const { result } = renderHook(() =>
                useDragDrop({ destinationDraftRegions: [], setDestinationDraftRegions: setDestMock }),
            );

            const sourceData = {
                type: 'source-widget' as const,
                widget: BASE_WIDGET,
                sourceRegionName: 'header',
                stagingId: 'stg-1',
            };

            act(() => {
                result.current.handleDragStart(makeDragStart(`${SRC_ID_PREFIX}stg-1`, sourceData));
            });

            expect(result.current.activeDragData).toEqual(sourceData);
        });

        it('ignores drag start for non-source items (draft reorder)', () => {
            const { result } = renderHook(() =>
                useDragDrop({ destinationDraftRegions: [], setDestinationDraftRegions: setDestMock }),
            );

            act(() => {
                result.current.handleDragStart(makeDragStart(`${DRAFT_ID_PREFIX}w1`));
            });

            expect(result.current.activeDragData).toBeNull();
        });
    });

    // ── handleDragEnd ─────────────────────────────────────────────────────────

    describe('handleDragEnd', () => {
        it('clears activeDragData on every drag end', () => {
            const { result } = renderHook(() =>
                useDragDrop({ destinationDraftRegions: [], setDestinationDraftRegions: setDestMock }),
            );

            act(() => {
                result.current.handleDragStart(makeDragStart(`${SRC_ID_PREFIX}stg-1`, {
                    type: 'source-widget', widget: BASE_WIDGET, sourceRegionName: 'header', stagingId: 'stg-1',
                }));
            });
            expect(result.current.activeDragData).not.toBeNull();

            act(() => {
                result.current.handleDragEnd(makeDragEnd(`${SRC_ID_PREFIX}stg-1`, null));
            });

            expect(result.current.activeDragData).toBeNull();
        });

        it('makes no mutation when there is no over target', () => {
            const { result } = renderHook(() =>
                useDragDrop({ destinationDraftRegions: [], setDestinationDraftRegions: setDestMock }),
            );

            act(() => {
                result.current.handleDragEnd(makeDragEnd(`${SRC_ID_PREFIX}stg-1`, null));
            });

            expect(setDestMock).not.toHaveBeenCalled();
        });

        it('inserts a new source widget into the target region', () => {
            const { result } = renderHook(() =>
                useDragDrop({ destinationDraftRegions: [], setDestinationDraftRegions: setDestMock }),
            );

            const sourceData = {
                type: 'source-widget' as const,
                widget: BASE_WIDGET,
                sourceRegionName: 'src-region',
                stagingId: 'stg-1',
            };

            act(() => {
                result.current.handleDragEnd(
                    makeDragEnd(
                        `${SRC_ID_PREFIX}stg-1`,
                        `${DEST_REGION_PREFIX}header`,
                        undefined, // no overData type → fallback to DEST_REGION_PREFIX
                        undefined,
                        undefined,
                        sourceData,
                    ),
                );
            });

            expect(setDestMock).toHaveBeenCalledOnce();
            const updater = setDestMock.mock.calls[0][0] as (prev: DraftRegion[]) => DraftRegion[];
            const nextRegions = updater([]);

            expect(nextRegions).toHaveLength(1);
            expect(nextRegions[0].regionName).toBe('header');
            expect(nextRegions[0].items).toHaveLength(1);
            expect((nextRegions[0].items[0] as DraftWidget).widget).toEqual(BASE_WIDGET);
            expect((nextRegions[0].items[0] as DraftWidget).isNew).toBe(true);
        });

        it('moves an already-staged item instead of creating a duplicate', () => {
            const stagedWidget = makeDraftWidget('w1', { isNew: true, stagingId: 'stg-1' });
            const startingRegion = makeRegion('header', stagedWidget);

            const { result } = renderHook(() =>
                useDragDrop({
                    destinationDraftRegions: [startingRegion],
                    setDestinationDraftRegions: setDestMock,
                }),
            );

            const sourceData = {
                type: 'source-widget' as const,
                widget: BASE_WIDGET,
                sourceRegionName: 'src-region',
                stagingId: 'stg-1', // same staging id as the already-staged item
            };

            act(() => {
                result.current.handleDragEnd(
                    makeDragEnd(
                        `${SRC_ID_PREFIX}stg-1`,
                        `${DEST_REGION_PREFIX}footer`,
                        undefined,
                        undefined,
                        undefined,
                        sourceData,
                    ),
                );
            });

            expect(setDestMock).toHaveBeenCalledOnce();
            const updater = setDestMock.mock.calls[0][0] as (prev: DraftRegion[]) => DraftRegion[];
            const nextRegions = updater([startingRegion]);

            // Item moved to footer, not duplicated
            const headerItems = nextRegions.find((r) => r.regionName === 'header')?.items ?? [];
            const footerItems = nextRegions.find((r) => r.regionName === 'footer')?.items ?? [];
            expect(headerItems).toHaveLength(0);
            expect(footerItems).toHaveLength(1);
        });

        it('moves a draft item from one region to another on drop', () => {
            const w1 = makeDraftWidget('w1');
            const w2 = makeDraftWidget('w2');
            const startingRegions = [makeRegion('header', w1), makeRegion('footer', w2)];

            const { result } = renderHook(() =>
                useDragDrop({
                    destinationDraftRegions: startingRegions,
                    setDestinationDraftRegions: setDestMock,
                }),
            );

            act(() => {
                result.current.handleDragEnd(
                    makeDragEnd(
                        w1.draftId,
                        `${DEST_REGION_PREFIX}footer`,
                        undefined,
                        undefined,
                        undefined,
                    ),
                );
            });

            expect(setDestMock).toHaveBeenCalledOnce();
            const updater = setDestMock.mock.calls[0][0] as (prev: DraftRegion[]) => DraftRegion[];
            const nextRegions = updater(startingRegions);

            const headerItems = nextRegions.find((r) => r.regionName === 'header')?.items ?? [];
            const footerItems = nextRegions.find((r) => r.regionName === 'footer')?.items ?? [];
            expect(headerItems).toHaveLength(0);
            expect(footerItems).toHaveLength(2); // w2 stays, w1 appended
        });

        it('moves an already-staged source item when dropped on a widget in a different region', () => {
            // Staged item in 'header' via checkbox; user drags from source panel → drops on w2 in 'footer'.
            const stagedWidget = makeDraftWidget('w1', { isNew: true, stagingId: 'stg-1' });
            const w2 = makeDraftWidget('w2');
            const startingRegions = [makeRegion('header', stagedWidget), makeRegion('footer', w2)];

            const { result } = renderHook(() =>
                useDragDrop({
                    destinationDraftRegions: startingRegions,
                    setDestinationDraftRegions: setDestMock,
                }),
            );

            const sourceData = {
                type: 'source-widget' as const,
                widget: BASE_WIDGET,
                sourceRegionName: 'src-header',
                stagingId: 'stg-1', // same stagingId as the already-staged item
            };

            act(() => {
                result.current.handleDragEnd(
                    makeDragEnd(
                        `${SRC_ID_PREFIX}stg-1`,
                        w2.draftId,
                        'draft-region-widget',
                        'footer',
                        w2.draftId,
                        sourceData,
                    ),
                );
            });

            expect(setDestMock).toHaveBeenCalledOnce();
            const updater = setDestMock.mock.calls[0][0] as (prev: typeof startingRegions) => typeof startingRegions;
            const nextRegions = updater(startingRegions);

            // Item must move to 'footer' (before w2), not duplicate.
            expect(nextRegions.find((r) => r.regionName === 'header')?.items).toHaveLength(0);
            expect(nextRegions.find((r) => r.regionName === 'footer')?.items).toHaveLength(2);
        });

        it('no-op when active draft id equals over id', () => {
            const w1 = makeDraftWidget('w1');
            const startingRegions = [makeRegion('header', w1)];

            const { result } = renderHook(() =>
                useDragDrop({
                    destinationDraftRegions: startingRegions,
                    setDestinationDraftRegions: setDestMock,
                }),
            );

            act(() => {
                result.current.handleDragEnd(makeDragEnd(w1.draftId, w1.draftId));
            });

            expect(setDestMock).not.toHaveBeenCalled();
        });
    });

    // ── handleDragOver ────────────────────────────────────────────────────────

    describe('handleDragOver', () => {
        it('moves a draft item to a different region during drag (cross-region live update)', () => {
            const w1 = makeDraftWidget('w1');
            const startingRegions = [makeRegion('header', w1), makeRegion('footer')];

            const { result } = renderHook(() =>
                useDragDrop({
                    destinationDraftRegions: startingRegions,
                    setDestinationDraftRegions: setDestMock,
                }),
            );

            act(() => {
                result.current.handleDragOver(
                    makeDragOver(
                        w1.draftId,
                        `${DEST_REGION_PREFIX}footer`,
                        'draft-region',
                        'footer',
                    ),
                );
            });

            expect(setDestMock).toHaveBeenCalledOnce();
            const updater = setDestMock.mock.calls[0][0] as (prev: DraftRegion[]) => DraftRegion[];
            const nextRegions = updater(startingRegions);

            expect(nextRegions.find((r) => r.regionName === 'header')?.items).toHaveLength(0);
            expect(nextRegions.find((r) => r.regionName === 'footer')?.items).toHaveLength(1);
        });

        it('skips update when source and target are in the same region', () => {
            const w1 = makeDraftWidget('w1');
            const w2 = makeDraftWidget('w2');
            const startingRegions = [makeRegion('header', w1, w2)];

            const { result } = renderHook(() =>
                useDragDrop({
                    destinationDraftRegions: startingRegions,
                    setDestinationDraftRegions: setDestMock,
                }),
            );

            act(() => {
                result.current.handleDragOver(
                    makeDragOver(w1.draftId, w2.draftId, 'draft-region-widget', 'header', w2.draftId),
                );
            });

            // setDestMock may be called but its updater returns the same array
            if (setDestMock.mock.calls.length > 0) {
                const updater = setDestMock.mock.calls[0][0] as (prev: DraftRegion[]) => DraftRegion[];
                const nextRegions = updater(startingRegions);
                // Within-region skip: regions should be unchanged
                expect(nextRegions).toBe(startingRegions);
            }
        });

        it('ignores source items — only draft items move live during drag', () => {
            const startingRegions = [makeRegion('header'), makeRegion('footer')];

            const { result } = renderHook(() =>
                useDragDrop({
                    destinationDraftRegions: startingRegions,
                    setDestinationDraftRegions: setDestMock,
                }),
            );

            act(() => {
                result.current.handleDragOver(
                    makeDragOver(
                        `${SRC_ID_PREFIX}stg-1`,
                        `${DEST_REGION_PREFIX}footer`,
                        'draft-region',
                        'footer',
                    ),
                );
            });

            expect(setDestMock).not.toHaveBeenCalled();
        });

        it('moves a draft item to a different region when hovering over a widget in the target region', () => {
            const w1 = makeDraftWidget('w1');
            const w2 = makeDraftWidget('w2');
            const startingRegions = [makeRegion('header', w1), makeRegion('footer', w2)];

            const { result } = renderHook(() =>
                useDragDrop({
                    destinationDraftRegions: startingRegions,
                    setDestinationDraftRegions: setDestMock,
                }),
            );

            // Drag w1 from 'header' and hover over w2 in 'footer' — cross-region via widget target.
            act(() => {
                result.current.handleDragOver(
                    makeDragOver(w1.draftId, w2.draftId, 'draft-region-widget', 'footer', w2.draftId),
                );
            });

            expect(setDestMock).toHaveBeenCalledOnce();
            const updater = setDestMock.mock.calls[0][0] as (prev: typeof startingRegions) => typeof startingRegions;
            const nextRegions = updater(startingRegions);

            expect(nextRegions.find((r) => r.regionName === 'header')?.items).toHaveLength(0);
            expect(nextRegions.find((r) => r.regionName === 'footer')?.items).toHaveLength(2);
        });

        it('ignores over events with no target', () => {
            const w1 = makeDraftWidget('w1');
            const { result } = renderHook(() =>
                useDragDrop({
                    destinationDraftRegions: [makeRegion('header', w1)],
                    setDestinationDraftRegions: setDestMock,
                }),
            );

            act(() => {
                result.current.handleDragOver({
                    active: { id: w1.draftId, data: { current: undefined } },
                    over: null,
                } as unknown as DragOverEvent);
            });

            expect(setDestMock).not.toHaveBeenCalled();
        });
    });
});
