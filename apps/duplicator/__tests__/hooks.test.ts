// @vitest-environment jsdom
/**
 * Tests for client-side SWR hooks. The jsdom environment is required because the hooks
 * call React's useState/useEffect and SWR's fetch machinery.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// ── Global fetch mock ─────────────────────────────────────────────────────────

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

// ── buildPageSnapshotKey ──────────────────────────────────────────────────────

import { buildPageSnapshotKey } from '../hooks/use-page-snapshot';

describe('buildPageSnapshotKey', () => {
    it('returns null when templateFile is null', () => {
        expect(buildPageSnapshotKey(1, null, null)).toBeNull();
    });

    it('builds the correct URL for a singleton template (no entityId)', () => {
        const key = buildPageSnapshotKey(1, 'pages/home', null);
        expect(key).toBe('/api/bc/page-snapshot?channel_id=1&template_file=pages%2Fhome');
    });

    it('includes entity_id when provided', () => {
        const key = buildPageSnapshotKey(2, 'pages/page', '42');
        expect(key).toContain('entity_id=42');
        expect(key).toContain('channel_id=2');
        expect(key).toContain('template_file=pages%2Fpage');
    });

    it('does not include entity_id when entityId is null', () => {
        const key = buildPageSnapshotKey(1, 'pages/home', null);
        expect(key).not.toContain('entity_id');
    });

    it('encodes special characters in template file names', () => {
        const key = buildPageSnapshotKey(1, 'pages/category', null);
        expect(key).toContain('template_file=pages%2Fcategory');
    });

    it('uses the channelId in the query string', () => {
        expect(buildPageSnapshotKey(99, 'pages/home', null)).toContain('channel_id=99');
    });
});

// ── useRestorePoints ──────────────────────────────────────────────────────────

import { useRestorePoints } from '../hooks/use-restore-points';

describe('useRestorePoints', () => {
    beforeEach(() => vi.resetAllMocks());

    it('does not fetch when disabled', () => {
        renderHook(() => useRestorePoints(false, 1));
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('fetches the correct URL when enabled', async () => {
        fetchMock.mockResolvedValue({
            ok: true,
            json: async () => ({ data: [] }),
        });

        renderHook(() => useRestorePoints(true, 2));

        await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
        expect(fetchMock).toHaveBeenCalledWith('/api/restore?channelId=2');
    });

    it('includes the channelId in the request URL', async () => {
        fetchMock.mockResolvedValue({
            ok: true,
            json: async () => ({ data: [] }),
        });

        renderHook(() => useRestorePoints(true, 7));

        await waitFor(() => expect(fetchMock).toHaveBeenCalled());
        expect(fetchMock.mock.calls[0][0]).toContain('channelId=7');
    });
});

// ── usePageSnapshot ───────────────────────────────────────────────────────────

import { usePageSnapshot } from '../hooks/use-page-snapshot';

describe('usePageSnapshot', () => {
    beforeEach(() => vi.resetAllMocks());

    it('does not fetch when templateFile is null', () => {
        renderHook(() => usePageSnapshot(1, null, null));
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('fetches when templateFile is provided', async () => {
        fetchMock.mockResolvedValue({
            ok: true,
            json: async () => ({ regions: [], globalRegions: [] }),
        });

        renderHook(() => usePageSnapshot(1, 'pages/home', null));

        await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
        const url = fetchMock.mock.calls[0][0] as string;
        expect(url).toContain('/api/bc/page-snapshot');
        expect(url).toContain('channel_id=1');
        expect(url).toContain('template_file=pages%2Fhome');
    });

    it('includes entity_id in the request for non-singleton templates', async () => {
        fetchMock.mockResolvedValue({
            ok: true,
            json: async () => ({ regions: [], globalRegions: [] }),
        });

        renderHook(() => usePageSnapshot(1, 'pages/page', '99'));

        await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
        expect(fetchMock.mock.calls[0][0]).toContain('entity_id=99');
    });

    it('returns the fetched snapshot data', async () => {
        const snapshot = { regions: [{ name: 'header', children: [] }], globalRegions: [] };
        fetchMock.mockResolvedValue({
            ok: true,
            json: async () => snapshot,
        });

        // Use a distinct key (channelId=3) so SWR does not return a cached result from a prior test.
        const { result } = renderHook(() => usePageSnapshot(3, 'pages/home', null));

        await waitFor(() => expect(result.current.data).toEqual(snapshot));
    });
});

// ── useDuplicate ──────────────────────────────────────────────────────────────

import { useDuplicate } from '../hooks/use-duplicate';

describe('useDuplicate', () => {
    beforeEach(() => vi.resetAllMocks());

    const payload = {
        channelId: 1,
        sourceTemplate: 'pages/home',
        sourceEntityId: null,
        destEntityId: null,
        mode: 'full' as const,
        mergeStrategy: 'overwrite' as const,
    };

    it('starts with isLoading = false and error = null', () => {
        const { result } = renderHook(() => useDuplicate());
        expect(result.current.isLoading).toBe(false);
        expect(result.current.error).toBeNull();
    });

    it('POSTs to /api/bc/duplicate with JSON body', async () => {
        fetchMock.mockResolvedValue({
            ok: true,
            json: async () => ({ success: true, destEntityId: '1' }),
        });
        // Also mock /api/plan and /api/history revalidation fetches (SWR mutate triggers them)
        fetchMock.mockResolvedValue({
            ok: true,
            json: async () => ({}),
        });

        const { result } = renderHook(() => useDuplicate());
        await act(() => result.current.duplicate(payload));

        const duplicateCall = fetchMock.mock.calls.find(
            (c) => c[0] === '/api/bc/duplicate',
        );
        expect(duplicateCall).toBeDefined();
        expect(duplicateCall![1]).toMatchObject({
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
        });
        expect(JSON.parse(duplicateCall![1].body as string)).toMatchObject({
            channelId: 1,
            sourceTemplate: 'pages/home',
            mode: 'full',
        });
    });

    it('returns the response data on success', async () => {
        fetchMock.mockResolvedValue({
            ok: true,
            json: async () => ({ success: true, destEntityId: '42' }),
        });

        const { result } = renderHook(() => useDuplicate());
        let response: Awaited<ReturnType<typeof result.current.duplicate>>;
        await act(async () => {
            response = await result.current.duplicate(payload);
        });

        expect(response!).toMatchObject({ success: true, destEntityId: '42' });
    });

    it('returns null and sets error on a non-ok response', async () => {
        fetchMock.mockResolvedValue({
            ok: false,
            json: async () => ({ error: 'Free plan limit reached' }),
        });

        const { result } = renderHook(() => useDuplicate());
        let response: Awaited<ReturnType<typeof result.current.duplicate>>;
        await act(async () => {
            response = await result.current.duplicate(payload);
        });

        expect(response!).toBeNull();
        expect(result.current.error).toBe('Free plan limit reached');
    });

    it('returns null and sets error on a fetch exception', async () => {
        fetchMock.mockRejectedValue(new Error('Network error'));

        const { result } = renderHook(() => useDuplicate());
        let response: Awaited<ReturnType<typeof result.current.duplicate>>;
        await act(async () => {
            response = await result.current.duplicate(payload);
        });

        expect(response!).toBeNull();
        expect(result.current.error).toBe('Network error');
    });

    it('resets isLoading to false after the request completes', async () => {
        fetchMock.mockResolvedValue({
            ok: true,
            json: async () => ({ success: true, destEntityId: '1' }),
        });

        const { result } = renderHook(() => useDuplicate());
        await act(() => result.current.duplicate(payload));

        expect(result.current.isLoading).toBe(false);
    });

    it('resets isLoading to false even when the request fails', async () => {
        fetchMock.mockRejectedValue(new Error('fail'));

        const { result } = renderHook(() => useDuplicate());
        await act(() => result.current.duplicate(payload));

        expect(result.current.isLoading).toBe(false);
    });
});
