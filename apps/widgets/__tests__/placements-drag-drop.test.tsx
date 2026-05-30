// @vitest-environment jsdom
/**
 * Coverage for the placements page drag-drop reorder — optimistic update,
 * success path, and rollback on API failure.
 */
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, act } from '@testing-library/react';
import type { DragEndEvent } from '@dnd-kit/core';
import type { PlacementRow } from '@/hooks/use-placements';

// ── dnd-kit stubs ─────────────────────────────────────────────────────────────

// Capture the latest onDragEnd from any DndContext so tests can trigger it.
let capturedOnDragEnd: ((event: DragEndEvent) => void) | null = null;

vi.mock('@dnd-kit/core', () => ({
    DndContext: ({
        children,
        onDragEnd,
    }: {
        children: React.ReactNode;
        onDragEnd?: (event: DragEndEvent) => void;
    }) => {
        capturedOnDragEnd = onDragEnd ?? null;
        return React.createElement(React.Fragment, null, children);
    },
    PointerSensor: class {},
    KeyboardSensor: class {},
    useSensor: vi.fn(() => ({})),
    useSensors: vi.fn((...s: unknown[]) => s),
    closestCenter: vi.fn(),
}));

vi.mock('@dnd-kit/sortable', () => ({
    SortableContext: ({ children }: { children: React.ReactNode }) =>
        React.createElement(React.Fragment, null, children),
    sortableKeyboardCoordinates: vi.fn(),
    verticalListSortingStrategy: vi.fn(),
    // Real arrayMove so the reorder logic is exercised.
    arrayMove: (arr: number[], from: number, to: number) => {
        const r = [...arr];
        r.splice(to, 0, r.splice(from, 1)[0]);
        return r;
    },
}));

vi.mock('@dnd-kit/modifiers', () => ({
    restrictToVerticalAxis: vi.fn(),
    restrictToParentElement: vi.fn(),
}));

// ── Other stubs ───────────────────────────────────────────────────────────────

const { toastErrorMock } = vi.hoisted(() => ({ toastErrorMock: vi.fn() }));

vi.mock('sonner', () => ({
    toast: { error: toastErrorMock, success: vi.fn() },
    Toaster: () => null,
}));

// Render each placement as a simple div so we can assert order by testid.
vi.mock('@/src/client/components/placements/sortable-placement-card', () => ({
    SortablePlacementCard: ({ placement }: { placement: PlacementRow }) =>
        React.createElement('div', { 'data-testid': `placement-${placement.id}` }, placement.label),
}));

// ── Hook mocks ────────────────────────────────────────────────────────────────

const {
    reorderPlacementsMock,
    usePlacementsMock,
    usePlacementMutationsMock,
} = vi.hoisted(() => ({
    reorderPlacementsMock: vi.fn(),
    usePlacementsMock: vi.fn(),
    usePlacementMutationsMock: vi.fn(),
}));

vi.mock('@/context/app-shell', () => ({
    useAppShell: () => ({ channelId: 1, plan: { tier: 'starter', storeHash: 'abc123' } }),
}));

vi.mock('@/hooks/use-channels', () => ({
    useChannels: () => ({ data: { data: [] } }),
}));

vi.mock('@/hooks/use-placements', () => ({
    usePlacements: usePlacementsMock,
    useAllPlacements: () => ({ data: [], isLoading: false, error: null }),
    usePlacementMutations: usePlacementMutationsMock,
}));

// ── Subject ───────────────────────────────────────────────────────────────────

import PlacementsPage from '@/src/client/features/placements/page';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makePlacement(id: number, overrides: Partial<PlacementRow> = {}): PlacementRow {
    return {
        id,
        storeHash: 'abc123',
        channelId: 1,
        pageTemplate: 'pages/home',
        entityId: null,
        entitySlug: null,
        regionName: 'header',
        sortOrder: id,
        label: `Placement ${id}`,
        overrideJson: null,
        bcPlacementUuid: null,
        widgetConfigId: 1,
        merchantWidgetTemplateId: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        ...overrides,
    };
}

function dragEnd(activeId: number, overId: number | null): DragEndEvent {
    return {
        active: { id: activeId },
        over: overId === null ? null : { id: overId },
    } as unknown as DragEndEvent;
}

function getCardIds(): string[] {
    return Array.from(document.querySelectorAll('[data-testid^="placement-"]'))
        .map((el) => el.getAttribute('data-testid') ?? '');
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('placements page drag-drop reorder', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        capturedOnDragEnd = null;
        toastErrorMock.mockReset();

        usePlacementMutationsMock.mockReturnValue({
            updatePlacement: vi.fn(),
            deletePlacement: vi.fn(),
            copyToChannel: vi.fn(),
            reorderPlacements: reorderPlacementsMock,
        });
    });

    afterEach(cleanup);

    it('renders placements grouped by region', () => {
        usePlacementsMock.mockReturnValue({
            data: [makePlacement(101), makePlacement(102), makePlacement(103)],
            isLoading: false,
            error: null,
        });
        reorderPlacementsMock.mockResolvedValue(undefined);

        render(<PlacementsPage />);

        expect(screen.getByTestId('placement-101')).toBeInTheDocument();
        expect(screen.getByTestId('placement-102')).toBeInTheDocument();
        expect(screen.getByTestId('placement-103')).toBeInTheDocument();
    });

    it('no-op when active and over are the same placement', async () => {
        usePlacementsMock.mockReturnValue({
            data: [makePlacement(101), makePlacement(102)],
            isLoading: false,
            error: null,
        });
        reorderPlacementsMock.mockResolvedValue(undefined);

        render(<PlacementsPage />);

        await act(async () => {
            capturedOnDragEnd!(dragEnd(101, 101));
        });

        expect(reorderPlacementsMock).not.toHaveBeenCalled();
        expect(getCardIds()).toEqual(['placement-101', 'placement-102']);
    });

    it('no-op when there is no over target', async () => {
        usePlacementsMock.mockReturnValue({
            data: [makePlacement(101), makePlacement(102)],
            isLoading: false,
            error: null,
        });
        reorderPlacementsMock.mockResolvedValue(undefined);

        render(<PlacementsPage />);

        await act(async () => {
            capturedOnDragEnd!(dragEnd(101, null));
        });

        expect(reorderPlacementsMock).not.toHaveBeenCalled();
    });

    it('applies an optimistic reorder and persists it via the API on success', async () => {
        usePlacementsMock.mockReturnValue({
            data: [makePlacement(101), makePlacement(102), makePlacement(103)],
            isLoading: false,
            error: null,
        });
        reorderPlacementsMock.mockResolvedValue(undefined);

        render(<PlacementsPage />);
        expect(getCardIds()).toEqual(['placement-101', 'placement-102', 'placement-103']);

        // Drag id:101 from index 0 onto id:102 at index 1 → new order [102, 101, 103]
        await act(async () => {
            capturedOnDragEnd!(dragEnd(101, 102));
        });

        expect(getCardIds()).toEqual(['placement-102', 'placement-101', 'placement-103']);
        expect(reorderPlacementsMock).toHaveBeenCalledWith([102, 101, 103]);
    });

    it('rolls back the optimistic update and shows a toast when the API fails', async () => {
        usePlacementsMock.mockReturnValue({
            data: [makePlacement(101), makePlacement(102), makePlacement(103)],
            isLoading: false,
            error: null,
        });
        reorderPlacementsMock.mockRejectedValue(new Error('Network error'));

        render(<PlacementsPage />);

        await act(async () => {
            capturedOnDragEnd!(dragEnd(101, 102));
        });

        // Rolled back to original order
        expect(getCardIds()).toEqual(['placement-101', 'placement-102', 'placement-103']);
        expect(toastErrorMock).toHaveBeenCalledWith('Failed to save new order.');
    });

    it('shows the active/history toggle for Starter+ plans', () => {
        usePlacementsMock.mockReturnValue({
            data: [makePlacement(101)],
            isLoading: false,
            error: null,
        });

        render(<PlacementsPage />);

        expect(screen.getByRole('button', { name: /active/i })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /history/i })).toBeInTheDocument();
    });
});
