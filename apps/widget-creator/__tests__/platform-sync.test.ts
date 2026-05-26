import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
    createPlatformClientMock,
    platformSyncEventCreateMock,
    platformSyncEventFindManyMock,
    platformSyncEventUpdateMock,
    upsertInstallMock,
} = vi.hoisted(() => ({
    createPlatformClientMock: vi.fn(),
    platformSyncEventCreateMock: vi.fn(),
    platformSyncEventFindManyMock: vi.fn(),
    platformSyncEventUpdateMock: vi.fn(),
    upsertInstallMock: vi.fn(),
}));

vi.mock('@arcane/platform-client', () => ({
    createPlatformClient: createPlatformClientMock,
}));

vi.mock('../lib/prisma', () => ({
    default: {
        platformSyncEvent: {
            create: platformSyncEventCreateMock,
            findMany: platformSyncEventFindManyMock,
            update: platformSyncEventUpdateMock,
        },
    },
}));

import { enqueuePlatformSyncEvent, processPlatformSyncBatch } from '../lib/platform-sync';

describe('platform sync outbox', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        process.env.PLATFORM_API_URL = 'http://platform.test';
        process.env.PLATFORM_API_TOKEN = 'secret-token';
        createPlatformClientMock.mockReturnValue({
            upsertInstall: upsertInstallMock,
        });
    });

    afterEach(() => {
        delete process.env.PLATFORM_API_URL;
        delete process.env.PLATFORM_API_TOKEN;
    });

    it('enqueues local events and strips undefined payload fields', async () => {
        platformSyncEventCreateMock.mockResolvedValue({ id: 'evt_1' });

        await expect(enqueuePlatformSyncEvent('install', {
            appSlug: 'widget-creator',
            installedAt: undefined,
            status: 'installed',
            storeHash: 'abc123',
        })).resolves.toBe('evt_1');

        expect(platformSyncEventCreateMock).toHaveBeenCalledWith({
            data: {
                eventType: 'install',
                payload: {
                    appSlug: 'widget-creator',
                    status: 'installed',
                    storeHash: 'abc123',
                },
                status: 'pending',
            },
            select: { id: true },
        });
    });

    it('marks outbox events delivered after Platform API sync succeeds', async () => {
        const payload = {
            appSlug: 'widget-creator',
            lastOpenedAt: '2026-05-10T00:00:00.000Z',
            status: 'installed',
            storeHash: 'abc123',
        };
        platformSyncEventFindManyMock.mockResolvedValue([{
            attempts: 0,
            createdAt: new Date(),
            eventType: 'install',
            id: 'evt_1',
            payload,
            updatedAt: new Date(),
        }]);
        platformSyncEventUpdateMock
            .mockResolvedValueOnce({ attempts: 1, eventType: 'install', payload })
            .mockResolvedValueOnce({});
        upsertInstallMock.mockResolvedValue({});

        await expect(processPlatformSyncBatch()).resolves.toMatchObject({
            delivered: 1,
            failed: 0,
            processed: 1,
            skipped: false,
        });

        expect(upsertInstallMock).toHaveBeenCalledWith('widget-creator', 'abc123', {
            accessTokenEncrypted: undefined,
            appName: undefined,
            installedAt: undefined,
            lastOpenedAt: '2026-05-10T00:00:00.000Z',
            ownerEmail: undefined,
            scopes: undefined,
            status: 'installed',
        });
        expect(platformSyncEventUpdateMock).toHaveBeenLastCalledWith({
            data: {
                deliveredAt: expect.any(Date),
                lastError: null,
                status: 'delivered',
            },
            where: { id: 'evt_1' },
        });
    });

    it('skips delivery when Platform API is not configured', async () => {
        delete process.env.PLATFORM_API_URL;
        delete process.env.PLATFORM_API_TOKEN;

        await expect(processPlatformSyncBatch()).resolves.toEqual({
            delivered: 0,
            failed: 0,
            processed: 0,
            skipped: true,
        });

        expect(platformSyncEventFindManyMock).not.toHaveBeenCalled();
    });

    it('marks outbox events failed when Platform API delivery fails', async () => {
        const payload = {
            appSlug: 'widget-creator',
            status: 'installed',
            storeHash: 'abc123',
        };
        platformSyncEventFindManyMock.mockResolvedValue([{
            attempts: 0,
            createdAt: new Date(),
            eventType: 'install',
            id: 'evt_1',
            payload,
            updatedAt: new Date(),
        }]);
        platformSyncEventUpdateMock
            .mockResolvedValueOnce({ attempts: 1, eventType: 'install', payload })
            .mockResolvedValueOnce({});
        upsertInstallMock.mockRejectedValue(new Error('Platform unavailable'));

        await expect(processPlatformSyncBatch()).resolves.toMatchObject({
            delivered: 0,
            failed: 1,
            processed: 1,
            skipped: false,
        });

        expect(platformSyncEventUpdateMock).toHaveBeenLastCalledWith({
            data: {
                lastError: 'Platform unavailable',
                nextAttemptAt: expect.any(Date),
                status: 'failed',
            },
            where: { id: 'evt_1' },
        });
    });
});
