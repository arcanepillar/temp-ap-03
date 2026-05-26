import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '@/src/server/app';
import { createHttpError } from '@/lib/http-core';

const {
    getOrCreatePlanMock,
    getSessionMock,
    exportMerchantTemplateMock,
    importMerchantTemplateMock,
    listMerchantTemplateVersionsMock,
    rollbackMerchantTemplateMock,
} = vi.hoisted(() => ({
    getOrCreatePlanMock: vi.fn(),
    getSessionMock: vi.fn(),
    exportMerchantTemplateMock: vi.fn(),
    importMerchantTemplateMock: vi.fn(),
    listMerchantTemplateVersionsMock: vi.fn(),
    rollbackMerchantTemplateMock: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
    getSessionFromRequest: getSessionMock,
}));

vi.mock('@/lib/db', () => ({
    getOrCreatePlan: getOrCreatePlanMock,
}));

vi.mock('@/lib/services/merchant-templates', () => ({
    exportMerchantTemplate: exportMerchantTemplateMock,
    importMerchantTemplate: importMerchantTemplateMock,
    listMerchantTemplateVersions: listMerchantTemplateVersionsMock,
    rollbackMerchantTemplate: rollbackMerchantTemplateMock,
}));

vi.mock('@/lib/events', () => ({ recordEvent: vi.fn() }));

const SESSION = {
    accessToken: 'access-token',
    storeHash: 'abc123',
    user: { id: 42 },
};

const request = (path: string, init?: RequestInit) =>
    createApp({ appSlug: 'widget-creator' }).request(path, init);

describe('merchant template version routes', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        getSessionMock.mockResolvedValue(SESSION);
        getOrCreatePlanMock.mockResolvedValue({ tier: 'starter' });
    });

    it('lists retained template versions for the session store', async () => {
        listMerchantTemplateVersionsMock.mockResolvedValue([
            {
                contentHash: 'hash-1',
                createdAt: '2026-05-17T10:00:00.000Z',
                createdByUserId: 42,
                description: null,
                id: 7,
                name: 'Hero',
                source: 'publish',
                versionNumber: 1,
            },
        ]);

        const res = await request('/api/merchant/templates/123/versions');

        await expect(res.json()).resolves.toEqual([
            expect.objectContaining({ id: 7, versionNumber: 1 }),
        ]);
        expect(res.status).toBe(200);
        expect(listMerchantTemplateVersionsMock).toHaveBeenCalledWith('abc123', 123, 'starter');
    });

    it('rolls back a retained version using the session access token', async () => {
        rollbackMerchantTemplateMock.mockResolvedValue({ id: 123, name: 'Hero' });

        const res = await request('/api/merchant/templates/123/versions/7/rollback', {
            method: 'POST',
        });

        await expect(res.json()).resolves.toEqual({ id: 123, name: 'Hero' });
        expect(res.status).toBe(200);
        expect(rollbackMerchantTemplateMock).toHaveBeenCalledWith(
            'abc123',
            123,
            7,
            'access-token',
            'starter',
            42,
        );
    });

    it('requires an access token for rollback', async () => {
        getSessionMock.mockResolvedValue({ ...SESSION, accessToken: null });

        const res = await request('/api/merchant/templates/123/versions/7/rollback', {
            method: 'POST',
        });

        await expect(res.json()).resolves.toEqual({ message: 'Missing access token.' });
        expect(res.status).toBe(401);
        expect(rollbackMerchantTemplateMock).not.toHaveBeenCalled();
    });

    it('returns service errors from version listing', async () => {
        listMerchantTemplateVersionsMock.mockRejectedValue(createHttpError(403, 'No history.'));

        const res = await request('/api/merchant/templates/123/versions');

        await expect(res.json()).resolves.toEqual({ message: 'No history.' });
        expect(res.status).toBe(403);
    });

    it('exports a merchant template for the session store', async () => {
        exportMerchantTemplateMock.mockResolvedValue({
            exportedAt: '2026-05-17T10:00:00.000Z',
            formatVersion: 1,
            sourceApp: 'widget-creator',
            template: {
                name: 'Hero',
                templateHtml: '<div>Hero</div>',
            },
        });

        const res = await request('/api/merchant/templates/123/export');

        await expect(res.json()).resolves.toEqual(expect.objectContaining({
            formatVersion: 1,
            sourceApp: 'widget-creator',
        }));
        expect(res.status).toBe(200);
        expect(exportMerchantTemplateMock).toHaveBeenCalledWith('abc123', 123, 'access-token', 'starter');
    });

    it('imports a merchant template export for the session store', async () => {
        importMerchantTemplateMock.mockResolvedValue({ id: 124, name: 'Imported Hero' });

        const res = await request('/api/merchant/templates/import', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                exportedAt: '2026-05-17T10:00:00.000Z',
                formatVersion: 1,
                sourceApp: 'widget-creator',
                template: {
                    name: 'Imported Hero',
                    templateHtml: '<div>Imported</div>',
                },
            }),
        });

        await expect(res.json()).resolves.toEqual({ id: 124, name: 'Imported Hero' });
        expect(res.status).toBe(201);
        expect(importMerchantTemplateMock).toHaveBeenCalledWith(
            'abc123',
            'access-token',
            expect.objectContaining({
                formatVersion: 1,
                sourceApp: 'widget-creator',
                template: expect.objectContaining({
                    name: 'Imported Hero',
                    templateHtml: '<div>Imported</div>',
                }),
            }),
            'starter',
            42,
        );
    });
});
