import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '@/src/server/app';

const {
    assertPlanCoversChannelMock,
    canDuplicateMock,
    createPageMock,
    createRestorePointMock,
    getOrCreatePlanMock,
    getPageSeoFieldsMock,
    getPageSnapshotMock,
    getSessionMock,
    incrementDuplicateCountMock,
    lockFreeChannelMock,
    logDuplicationMock,
    patchPageSeoFieldsMock,
    publishPageWidgetsMock,
    setActivatedChannelsMock,
} = vi.hoisted(() => ({
    assertPlanCoversChannelMock: vi.fn(),
    canDuplicateMock: vi.fn(),
    createPageMock: vi.fn(),
    createRestorePointMock: vi.fn(),
    getOrCreatePlanMock: vi.fn(),
    getPageSeoFieldsMock: vi.fn(),
    getPageSnapshotMock: vi.fn(),
    getSessionMock: vi.fn(),
    incrementDuplicateCountMock: vi.fn(),
    lockFreeChannelMock: vi.fn(),
    logDuplicationMock: vi.fn(),
    patchPageSeoFieldsMock: vi.fn(),
    publishPageWidgetsMock: vi.fn(),
    setActivatedChannelsMock: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
    getSessionFromRequest: getSessionMock,
}));

vi.mock('@/lib/db', () => ({
    canDuplicate: canDuplicateMock,
    createRestorePoint: createRestorePointMock,
    getOrCreatePlan: getOrCreatePlanMock,
    incrementDuplicateCount: incrementDuplicateCountMock,
    lockFreeChannel: lockFreeChannelMock,
    logDuplication: logDuplicationMock,
    RESTORE_POINT_MAX_BYTES: 500_000,
    setActivatedChannels: setActivatedChannelsMock,
}));

vi.mock('@/lib/services/channel-access', () => ({
    assertPlanCoversChannel: assertPlanCoversChannelMock,
}));

vi.mock('@/lib/services/bigcommerce-content', () => ({
    createPage: createPageMock,
    getPageSeoFields: getPageSeoFieldsMock,
    getPageSnapshot: getPageSnapshotMock,
    patchPageSeoFields: patchPageSeoFieldsMock,
    publishPageWidgets: publishPageWidgetsMock,
}));

vi.mock('@/lib/events', () => ({ recordEvent: vi.fn() }));

const makeRequest = (body: unknown) =>
    createApp({ appSlug: 'duplicator' }).request('/api/bc/duplicate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });

describe('duplicate route', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(console, 'error').mockImplementation(() => undefined);

        getSessionMock.mockResolvedValue({
            accessToken: 'access-token',
            storeHash: 'abc123',
            user: { id: 7 },
        });
        getOrCreatePlanMock.mockResolvedValue({
            activatedChannelIds: [1],
            channelCount: 1,
            duplicateCount: 0,
            lockedChannelId: null,
            tier: 'starter',
        });
        assertPlanCoversChannelMock.mockResolvedValue(undefined);
        getPageSnapshotMock.mockResolvedValue({
            regions: [{ name: 'main', children: [] }],
        });
        createPageMock.mockResolvedValue({ id: 99 });
        publishPageWidgetsMock.mockResolvedValue(undefined);
        logDuplicationMock.mockResolvedValue({ id: 1 });
        setActivatedChannelsMock.mockResolvedValue({ activatedChannelIds: [1] });
    });

    it('rejects cross-channel duplication requests', async () => {
        const response = await makeRequest({
            channelId: 1,
            destChannelId: 2,
            sourceTemplate: 'pages/page',
            sourceEntityId: '12',
            destTemplate: 'pages/page',
            destEntityId: '34',
            mode: 'full',
            mergeStrategy: 'overwrite',
        });

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toEqual({
            message: 'Cross-channel duplication is currently disabled.',
        });
        expect(createPageMock).not.toHaveBeenCalled();
        expect(publishPageWidgetsMock).not.toHaveBeenCalled();
    });

    it('creates and publishes new pages in the selected channel only', async () => {
        const response = await makeRequest({
            channelId: 7,
            sourceTemplate: 'pages/page',
            sourceEntityId: '12',
            destTemplate: 'pages/page',
            destEntityId: null,
            newPageData: {
                name: 'New page',
                url: '/new-page/',
                is_visible: true,
            },
            mode: 'full',
            mergeStrategy: 'overwrite',
        });

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({
            success: true,
            destEntityId: '99',
        });
        expect(assertPlanCoversChannelMock).toHaveBeenCalledWith(
            'access-token',
            'abc123',
            7,
            expect.objectContaining({ tier: 'starter' }),
        );
        expect(createPageMock).toHaveBeenCalledWith('access-token', 'abc123', {
            type: 'page',
            name: 'New page',
            url: '/new-page/',
            is_visible: true,
            channel_id: 7,
        });
        expect(publishPageWidgetsMock).toHaveBeenCalledWith('access-token', 'abc123', {
            channelId: 7,
            templateFile: 'pages/page',
            entityId: '99',
            regions: [{ name: 'main', children: [] }],
        });
    });
});
