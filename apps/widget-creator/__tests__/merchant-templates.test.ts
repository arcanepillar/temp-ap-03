import { afterEach, describe, expect, it, vi } from 'vitest';

// ── Mocks ─────────────────────────────────────────────────────────────────────

const {
    mtCountMock, mtFindManyMock, mtCreateMock, mtFindFirstMock, mtFindUniqueOrThrowMock, mtUpdateMock, mtDeleteMock,
    versionCreateMock, versionDeleteManyMock, versionFindFirstMock, versionFindManyMock,
    bcGetMock, bcPostMock, bcPutMock, bcDeleteMock,
} = vi.hoisted(() => ({
    mtCountMock: vi.fn(),
    mtFindManyMock: vi.fn(),
    mtCreateMock: vi.fn(),
    mtFindFirstMock: vi.fn(),
    mtFindUniqueOrThrowMock: vi.fn(),
    mtUpdateMock: vi.fn(),
    mtDeleteMock: vi.fn(),
    versionCreateMock: vi.fn(),
    versionDeleteManyMock: vi.fn(),
    versionFindFirstMock: vi.fn(),
    versionFindManyMock: vi.fn(),
    bcGetMock: vi.fn(),
    bcPostMock: vi.fn(),
    bcPutMock: vi.fn(),
    bcDeleteMock: vi.fn(),
}));

vi.mock('../lib/prisma', () => ({
    default: {
        merchantWidgetTemplate: {
            count: mtCountMock,
            findMany: mtFindManyMock,
            create: mtCreateMock,
            findFirst: mtFindFirstMock,
            findUniqueOrThrow: mtFindUniqueOrThrowMock,
            update: mtUpdateMock,
            delete: mtDeleteMock,
        },
        merchantWidgetVersion: {
            create: versionCreateMock,
            deleteMany: versionDeleteManyMock,
            findFirst: versionFindFirstMock,
            findMany: versionFindManyMock,
        },
    },
}));

vi.mock('../lib/auth', () => ({
    bigcommerceClient: vi.fn(() => ({
        get: bcGetMock,
        post: bcPostMock,
        put: bcPutMock,
        delete: bcDeleteMock,
    })),
}));

import {
    listMerchantTemplates,
    createMerchantTemplate,
    getMerchantTemplateForEdit,
    updateMerchantTemplate,
    listMerchantTemplateVersions,
    rollbackMerchantTemplate,
    exportMerchantTemplate,
    importMerchantTemplate,
    deleteMerchantTemplate,
} from '../lib/services/merchant-templates';

// ── Fixtures ──────────────────────────────────────────────────────────────────

const STORE = 'store1';
const ACCESS = 'tok';

function makeMerchantTemplate(overrides: Record<string, unknown> = {}) {
    return {
        id: 1, storeHash: STORE,
        bcTemplateUuid: 'bc-mt-uuid', name: 'My Widget',
        description: null, thumbnailUrl: null, isActive: true,
        createdAt: new Date(), updatedAt: new Date(),
        ...overrides,
    };
}

// ── listMerchantTemplates ─────────────────────────────────────────────────────

describe('listMerchantTemplates', () => {
    afterEach(() => vi.resetAllMocks());

    it('returns templates for the store', async () => {
        const templates = [makeMerchantTemplate()];
        mtFindManyMock.mockResolvedValue(templates);

        const result = await listMerchantTemplates(STORE);

        expect(mtFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
            where: { storeHash: STORE, archivedAt: null, isActive: true },
            include: expect.objectContaining({
                _count: expect.any(Object),
            }),
        }));
        expect(result).toEqual([{ ...templates[0], placementCount: 0 }]);
    });

    it('counts placements for the requested channel', async () => {
        mtFindManyMock.mockResolvedValue([
            makeMerchantTemplate({ _count: { placements: 2 } }),
        ]);

        const result = await listMerchantTemplates(STORE, 3);

        expect(mtFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
            include: {
                _count: {
                    select: {
                        placements: { where: { channelId: 3 } },
                    },
                },
            },
        }));
        expect(result[0].placementCount).toBe(2);
    });

    it('returns an empty array when no templates exist', async () => {
        mtFindManyMock.mockResolvedValue([]);
        expect(await listMerchantTemplates(STORE)).toEqual([]);
    });
});

// ── createMerchantTemplate ────────────────────────────────────────────────────

describe('createMerchantTemplate', () => {
    afterEach(() => vi.resetAllMocks());

    it('posts the template payload to BC and stores only the UUID', async () => {
        bcPostMock.mockResolvedValue({ data: { uuid: 'new-bc-uuid' } });
        mtCountMock.mockResolvedValue(0);
        mtCreateMock.mockResolvedValue(makeMerchantTemplate({ bcTemplateUuid: 'new-bc-uuid' }));
        mtFindUniqueOrThrowMock.mockResolvedValue(makeMerchantTemplate({ bcTemplateUuid: 'new-bc-uuid' }));

        const input = {
            name: 'My Widget',
            templateHtml: '<div>{{text}}</div>',
            schema: [{ type: 'text', id: 'text', label: 'Text' }],
        };

        const result = await createMerchantTemplate(STORE, ACCESS, input);

        expect(bcPostMock).toHaveBeenCalledWith(
            '/content/widget-templates',
            {
                name: 'My Widget',
                template: '<div>{{text}}</div>',
                schema: [{ type: 'text', id: 'text', label: 'Text' }],
            },
        );

        // DB stores only UUID + metadata, never editable template content.
        expect(mtCreateMock).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    bcTemplateUuid: 'new-bc-uuid',
                    storeHash: STORE,
                    name: 'My Widget',
                }),
            }),
        );
        const data = mtCreateMock.mock.calls[0][0].data;
        expect(data).not.toHaveProperty('templateHtml');
        expect(data).not.toHaveProperty('templateCss');
        expect(data).not.toHaveProperty('templateJs');
        expect(data).not.toHaveProperty('storefrontApiQuery');
        expect(data).not.toHaveProperty('schema');

        expect(result.bcTemplateUuid).toBe('new-bc-uuid');
    });

    it('saves description metadata and assembles optional template parts', async () => {
        bcPostMock.mockResolvedValue({ data: { uuid: 'uuid-2' } });
        mtCountMock.mockResolvedValue(0);
        mtCreateMock.mockResolvedValue(makeMerchantTemplate({ description: 'Cool widget' }));
        mtFindUniqueOrThrowMock.mockResolvedValue(makeMerchantTemplate({ description: 'Cool widget' }));

        await createMerchantTemplate(STORE, ACCESS, {
            name: 'My Widget',
            description: 'Cool widget',
            templateHtml: '<div>Body</div>',
            templateCss: '.widget { color: red; }',
            templateJs: 'console.log("widget");',
            storefrontApiQuery: 'query Storefront { site { settings { storeName } } }',
            schema: [{ type: 'text', id: 'title', label: 'Title' }],
        });

        expect(bcPostMock).toHaveBeenCalledWith('/content/widget-templates', {
            name: 'My Widget',
            template: [
                '<style>\n.widget { color: red; }\n</style>',
                '<div>Body</div>',
                '<script>\nconsole.log("widget");\n</script>',
            ].join('\n'),
            storefront_api_query: 'query Storefront { site { settings { storeName } } }',
            schema: [{ type: 'text', id: 'title', label: 'Title' }],
        });
        expect(mtCreateMock).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                description: 'Cool widget',
            }),
        }));
    });

    it('enforces published widget limits before provisioning in BigCommerce', async () => {
        mtCountMock.mockResolvedValue(1);

        await expect(createMerchantTemplate(STORE, ACCESS, {
            name: 'Second Widget',
            templateHtml: '<div>Second</div>',
        }, 'free')).rejects.toMatchObject({
            message: 'Your plan allows 1 published widget template. Upgrade to create more.',
            status: 403,
        });

        expect(bcPostMock).not.toHaveBeenCalled();
        expect(mtCreateMock).not.toHaveBeenCalled();
    });

    it('does not record version snapshots for free plans', async () => {
        bcPostMock.mockResolvedValue({ data: { uuid: 'new-bc-uuid' } });
        mtCountMock.mockResolvedValue(0);
        mtCreateMock.mockResolvedValue(makeMerchantTemplate({ bcTemplateUuid: 'new-bc-uuid' }));
        mtFindUniqueOrThrowMock.mockResolvedValue(makeMerchantTemplate({ bcTemplateUuid: 'new-bc-uuid' }));

        await createMerchantTemplate(STORE, ACCESS, {
            name: 'Free Widget',
            templateHtml: '<div>Free</div>',
        }, 'free');

        expect(versionCreateMock).not.toHaveBeenCalled();
        expect(versionDeleteManyMock).not.toHaveBeenCalled();
    });

    it('records and prunes plan-retained version snapshots', async () => {
        bcPostMock.mockResolvedValue({ data: { uuid: 'new-bc-uuid' } });
        mtCountMock.mockResolvedValue(0);
        mtCreateMock.mockResolvedValue(makeMerchantTemplate({ id: 10, bcTemplateUuid: 'new-bc-uuid' }));
        mtFindUniqueOrThrowMock.mockResolvedValue(makeMerchantTemplate({ id: 10, bcTemplateUuid: 'new-bc-uuid' }));
        versionFindFirstMock.mockResolvedValue({ versionNumber: 3 });
        versionCreateMock.mockResolvedValue({ id: 14, versionNumber: 4 });
        versionFindManyMock.mockResolvedValue([{ id: 1 }, { id: 2 }]);

        await createMerchantTemplate(STORE, ACCESS, {
            name: 'Starter Widget',
            templateHtml: '<div>Starter</div>',
        }, 'starter', 77);

        expect(versionCreateMock).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                createdByUserId: 77,
                merchantWidgetTemplateId: 10,
                source: 'publish',
                versionNumber: 4,
            }),
        }));
        expect(versionFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
            orderBy: { versionNumber: 'desc' },
            skip: 3,
            where: { merchantWidgetTemplateId: 10 },
        }));
        expect(versionDeleteManyMock).toHaveBeenCalledWith({
            where: { id: { in: [1, 2] } },
        });
        expect(mtUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                lastKnownVersion: 4,
                lastKnownHash: expect.any(String),
            }),
            where: { id: 10 },
        }));
    });
});

// ── getMerchantTemplateForEdit ────────────────────────────────────────────────

describe('getMerchantTemplateForEdit', () => {
    afterEach(() => vi.resetAllMocks());

    it('loads the BC template and splits stored HTML/CSS/JS parts', async () => {
        mtFindFirstMock.mockResolvedValue(makeMerchantTemplate({ _count: { placements: 1 } }));
        bcGetMock.mockResolvedValue({
            data: {
                name: 'Remote Name',
                template: [
                    '<style>\n.widget { color: red; }\n</style>',
                    '<div>Body</div>',
                    '<script>\nconsole.log("widget");\n</script>',
                ].join('\n'),
                storefront_api_query: 'query Storefront { site { settings { storeName } } }',
                schema: [{ type: 'text', id: 'title', label: 'Title' }],
            },
        });

        const result = await getMerchantTemplateForEdit(STORE, 1, ACCESS, 2);

        expect(bcGetMock).toHaveBeenCalledWith('/content/widget-templates/bc-mt-uuid');
        expect(result).toMatchObject({
            name: 'Remote Name',
            templateHtml: '<div>Body</div>',
            templateCss: '.widget { color: red; }',
            templateJs: 'console.log("widget");',
            storefrontApiQuery: 'query Storefront { site { settings { storeName } } }',
            placementCount: 1,
        });
        expect(result.schema).toEqual([{ type: 'text', id: 'title', label: 'Title' }]);
    });

    it('throws 404 when the template does not belong to the store', async () => {
        mtFindFirstMock.mockResolvedValue(null);

        await expect(getMerchantTemplateForEdit(STORE, 99, ACCESS))
            .rejects.toMatchObject({ status: 404 });
    });

    it('archives the local row when the BC template is stale', async () => {
        mtFindFirstMock.mockResolvedValue(makeMerchantTemplate());
        bcGetMock.mockRejectedValue(Object.assign(new Error('Not found'), { status: 404 }));
        mtUpdateMock.mockResolvedValue(makeMerchantTemplate({ archivedAt: new Date(), isActive: false }));

        await expect(getMerchantTemplateForEdit(STORE, 1, ACCESS))
            .rejects.toMatchObject({
                message: 'Merchant widget no longer exists in BigCommerce. It has been archived locally.',
                status: 404,
            });

        expect(mtUpdateMock).toHaveBeenCalledWith({
            where: { id: 1 },
            data: expect.objectContaining({ isActive: false }),
        });
    });
});

// ── updateMerchantTemplate ───────────────────────────────────────────────────

describe('updateMerchantTemplate', () => {
    afterEach(() => vi.resetAllMocks());

    it('puts a new BC template version and updates local metadata', async () => {
        mtFindFirstMock.mockResolvedValue(makeMerchantTemplate());
        mtUpdateMock.mockResolvedValue(makeMerchantTemplate({ name: 'Updated', description: 'New desc' }));
        mtFindUniqueOrThrowMock.mockResolvedValue(makeMerchantTemplate({ name: 'Updated', description: 'New desc' }));
        bcPutMock.mockResolvedValue({ data: { uuid: 'bc-mt-uuid' } });

        const result = await updateMerchantTemplate(STORE, 1, ACCESS, {
            name: 'Updated',
            description: 'New desc',
            templateHtml: '<div>Updated</div>',
            schema: [{ type: 'text', id: 'title', label: 'Title' }],
        });

        expect(bcPutMock).toHaveBeenCalledWith('/content/widget-templates/bc-mt-uuid', {
            name: 'Updated',
            template: '<div>Updated</div>',
            schema: [{ type: 'text', id: 'title', label: 'Title' }],
            create_new_version: true,
        });
        expect(mtUpdateMock).toHaveBeenCalledWith({
            where: { id: 1 },
            data: expect.objectContaining({ name: 'Updated', description: 'New desc' }),
        });
        expect(result.name).toBe('Updated');
    });

    it('archives the local row when update finds a stale BC template UUID', async () => {
        mtFindFirstMock.mockResolvedValue(makeMerchantTemplate());
        bcPutMock.mockRejectedValue({ response: { status: 404 } });
        mtUpdateMock.mockResolvedValue(makeMerchantTemplate({ archivedAt: new Date(), isActive: false }));

        await expect(updateMerchantTemplate(STORE, 1, ACCESS, {
            name: 'Updated',
            templateHtml: '<div>Updated</div>',
        })).rejects.toMatchObject({ status: 404 });

        expect(mtUpdateMock).toHaveBeenCalledWith({
            where: { id: 1 },
            data: expect.objectContaining({ isActive: false }),
        });
        expect(versionCreateMock).not.toHaveBeenCalled();
    });
});

// ── merchant template versions ───────────────────────────────────────────────

describe('merchant template versions', () => {
    afterEach(() => vi.resetAllMocks());

    it('lists retained versions for paid plans', async () => {
        const createdAt = new Date('2026-05-17T10:00:00.000Z');
        mtFindFirstMock.mockResolvedValue({ id: 1 });
        versionFindManyMock.mockResolvedValue([
            {
                id: 7,
                versionNumber: 2,
                source: 'publish',
                name: 'Hero',
                description: null,
                contentHash: 'hash-2',
                createdAt,
                createdByUserId: 42,
            },
        ]);

        const result = await listMerchantTemplateVersions(STORE, 1, 'starter');

        expect(mtFindFirstMock).toHaveBeenCalledWith({
            where: { id: 1, storeHash: STORE, archivedAt: null, isActive: true },
            select: { id: true },
        });
        expect(versionFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
            where: { merchantWidgetTemplateId: 1, storeHash: STORE },
            orderBy: { versionNumber: 'desc' },
        }));
        expect(result).toEqual([
            expect.objectContaining({ id: 7, versionNumber: 2, contentHash: 'hash-2' }),
        ]);
    });

    it('blocks version history on free plans', async () => {
        await expect(listMerchantTemplateVersions(STORE, 1, 'free'))
            .rejects.toMatchObject({ status: 403 });

        expect(mtFindFirstMock).not.toHaveBeenCalled();
        expect(versionFindManyMock).not.toHaveBeenCalled();
    });

    it('publishes a retained snapshot back to BigCommerce and records a rollback version', async () => {
        mtFindFirstMock.mockResolvedValue(makeMerchantTemplate());
        versionFindFirstMock
            .mockResolvedValueOnce({
                id: 7,
                merchantWidgetTemplateId: 1,
                storeHash: STORE,
                versionNumber: 2,
                source: 'publish',
                name: 'Old Hero',
                description: 'Old desc',
                templateHtml: '<section>{{heading}}</section>',
                templateCss: '.hero { color: red; }',
                templateJs: 'console.log("old");',
                storefrontApiQuery: 'query { site { settings { storeName } } }',
                schema: [{ type: 'text', id: 'heading', label: 'Heading' }],
                contentHash: 'old-hash',
                createdByUserId: 42,
                createdAt: new Date('2026-05-17T10:00:00.000Z'),
            })
            .mockResolvedValueOnce({ versionNumber: 2 });
        bcPutMock.mockResolvedValue({ data: { uuid: 'bc-mt-uuid' } });
        mtUpdateMock.mockResolvedValue(makeMerchantTemplate({ name: 'Old Hero', description: 'Old desc' }));
        versionCreateMock.mockResolvedValue({ id: 8, versionNumber: 3 });
        versionFindManyMock.mockResolvedValue([]);
        mtFindUniqueOrThrowMock.mockResolvedValue(makeMerchantTemplate({ name: 'Old Hero', description: 'Old desc' }));

        const result = await rollbackMerchantTemplate(STORE, 1, 7, ACCESS, 'starter', 99);

        expect(bcPutMock).toHaveBeenCalledWith('/content/widget-templates/bc-mt-uuid', {
            name: 'Old Hero',
            template: [
                '<style>\n.hero { color: red; }\n</style>',
                '<section>{{heading}}</section>',
                '<script>\nconsole.log("old");\n</script>',
            ].join('\n'),
            storefront_api_query: 'query { site { settings { storeName } } }',
            schema: [{ type: 'text', id: 'heading', label: 'Heading' }],
            create_new_version: true,
        });
        expect(mtUpdateMock).toHaveBeenCalledWith({
            where: { id: 1 },
            data: expect.objectContaining({ name: 'Old Hero', description: 'Old desc' }),
        });
        expect(versionCreateMock).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                createdByUserId: 99,
                merchantWidgetTemplateId: 1,
                source: 'rollback',
                versionNumber: 3,
            }),
        }));
        expect(result.name).toBe('Old Hero');
    });

    it('throws 404 when rollback version is not retained for the template', async () => {
        mtFindFirstMock.mockResolvedValue(makeMerchantTemplate());
        versionFindFirstMock.mockResolvedValue(null);

        await expect(rollbackMerchantTemplate(STORE, 1, 999, ACCESS, 'starter'))
            .rejects.toMatchObject({ status: 404 });

        expect(bcPutMock).not.toHaveBeenCalled();
    });

    it('archives the local row when rollback finds a stale BC template UUID', async () => {
        mtFindFirstMock.mockResolvedValue(makeMerchantTemplate());
        versionFindFirstMock.mockResolvedValue({
            id: 7,
            merchantWidgetTemplateId: 1,
            storeHash: STORE,
            versionNumber: 2,
            source: 'publish',
            name: 'Old Hero',
            description: null,
            templateHtml: '<section>Old</section>',
            templateCss: null,
            templateJs: null,
            storefrontApiQuery: null,
            schema: null,
            contentHash: 'old-hash',
            createdByUserId: 42,
            createdAt: new Date('2026-05-17T10:00:00.000Z'),
        });
        bcPutMock.mockRejectedValue({ statusCode: 404 });
        mtUpdateMock.mockResolvedValue(makeMerchantTemplate({ archivedAt: new Date(), isActive: false }));

        await expect(rollbackMerchantTemplate(STORE, 1, 7, ACCESS, 'starter'))
            .rejects.toMatchObject({ status: 404 });

        expect(mtUpdateMock).toHaveBeenCalledWith({
            where: { id: 1 },
            data: expect.objectContaining({ isActive: false }),
        });
        expect(versionCreateMock).not.toHaveBeenCalled();
    });
});

// ── import/export ────────────────────────────────────────────────────────────

describe('merchant template import/export', () => {
    afterEach(() => vi.resetAllMocks());

    it('exports current BigCommerce template content for Pro plans', async () => {
        mtFindFirstMock.mockResolvedValue(makeMerchantTemplate({ _count: { placements: 0 } }));
        bcGetMock.mockResolvedValue({
            data: {
                name: 'Exported Widget',
                template: '<div>{{heading}}</div>',
                storefront_api_query: 'query { site { settings { storeName } } }',
                schema: [{ type: 'text', id: 'heading', label: 'Heading' }],
            },
        });

        const result = await exportMerchantTemplate(STORE, 1, ACCESS, 'pro');

        expect(bcGetMock).toHaveBeenCalledWith('/content/widget-templates/bc-mt-uuid');
        expect(result).toMatchObject({
            formatVersion: 1,
            sourceApp: 'widget-creator',
            template: {
                name: 'Exported Widget',
                templateHtml: '<div>{{heading}}</div>',
                storefrontApiQuery: 'query { site { settings { storeName } } }',
                schema: [{ type: 'text', id: 'heading', label: 'Heading' }],
            },
        });
        expect(result.exportedAt).toEqual(expect.any(String));
    });

    it('blocks export on Starter and Free plans', async () => {
        await expect(exportMerchantTemplate(STORE, 1, ACCESS, 'starter'))
            .rejects.toMatchObject({ status: 403 });

        expect(mtFindFirstMock).not.toHaveBeenCalled();
        expect(bcGetMock).not.toHaveBeenCalled();
    });

    it('imports a valid Widget Creator export through the normal create flow', async () => {
        bcPostMock.mockResolvedValue({ data: { uuid: 'imported-bc-uuid' } });
        mtCountMock.mockResolvedValue(0);
        mtCreateMock.mockResolvedValue(makeMerchantTemplate({ bcTemplateUuid: 'imported-bc-uuid', name: 'Imported' }));
        mtFindUniqueOrThrowMock.mockResolvedValue(makeMerchantTemplate({ bcTemplateUuid: 'imported-bc-uuid', name: 'Imported' }));
        versionFindFirstMock.mockResolvedValue({ versionNumber: 4 });
        versionCreateMock.mockResolvedValue({ id: 8, versionNumber: 5 });
        versionFindManyMock.mockResolvedValue([]);

        const result = await importMerchantTemplate(STORE, ACCESS, {
            exportedAt: '2026-05-17T10:00:00.000Z',
            formatVersion: 1,
            sourceApp: 'widget-creator',
            template: {
                name: 'Imported',
                templateHtml: '<div>Imported</div>',
                templateCss: null,
                templateJs: null,
                storefrontApiQuery: null,
                schema: null,
            },
        }, 'pro', 42);

        expect(bcPostMock).toHaveBeenCalledWith('/content/widget-templates', {
            name: 'Imported',
            template: '<div>Imported</div>',
        });
        expect(versionCreateMock).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                createdByUserId: 42,
                source: 'publish',
                versionNumber: 5,
            }),
        }));
        expect(result.bcTemplateUuid).toBe('imported-bc-uuid');
    });

    it('rejects invalid import files', async () => {
        await expect(importMerchantTemplate(STORE, ACCESS, {
            exportedAt: '2026-05-17T10:00:00.000Z',
            formatVersion: 1,
            sourceApp: 'widget-creator',
            template: {
                name: '',
                templateHtml: '',
            },
        }, 'pro')).rejects.toMatchObject({ status: 400 });

        expect(bcPostMock).not.toHaveBeenCalled();
    });
});

// ── deleteMerchantTemplate ────────────────────────────────────────────────────

describe('deleteMerchantTemplate', () => {
    afterEach(() => vi.resetAllMocks());

    it('throws 404 when the template does not exist', async () => {
        mtFindFirstMock.mockResolvedValue(null);

        await expect(deleteMerchantTemplate(STORE, 99, ACCESS))
            .rejects.toMatchObject({ status: 404 });
    });

    it('deletes the BC template then archives the local row', async () => {
        mtFindFirstMock.mockResolvedValue(makeMerchantTemplate());
        bcDeleteMock.mockResolvedValue({});
        mtUpdateMock.mockResolvedValue(makeMerchantTemplate({ archivedAt: new Date(), isActive: false }));

        await deleteMerchantTemplate(STORE, 1, ACCESS);

        expect(bcDeleteMock).toHaveBeenCalledWith('/content/widget-templates/bc-mt-uuid');
        expect(mtUpdateMock).toHaveBeenCalledWith({
            where: { id: 1 },
            data: expect.objectContaining({ isActive: false }),
        });
    });

    it('still archives the local row when the BC delete fails', async () => {
        mtFindFirstMock.mockResolvedValue(makeMerchantTemplate());
        bcDeleteMock.mockRejectedValue(Object.assign(new Error('BC 404'), { status: 404 }));
        mtUpdateMock.mockResolvedValue(makeMerchantTemplate({ archivedAt: new Date(), isActive: false }));

        await expect(deleteMerchantTemplate(STORE, 1, ACCESS)).resolves.toBeUndefined();

        expect(mtUpdateMock).toHaveBeenCalled();
    });

    it('does not archive the local row when BC delete fails for a non-404 error', async () => {
        mtFindFirstMock.mockResolvedValue(makeMerchantTemplate());
        bcDeleteMock.mockRejectedValue(Object.assign(new Error('BC unavailable'), { status: 500 }));

        await expect(deleteMerchantTemplate(STORE, 1, ACCESS))
            .rejects.toMatchObject({ message: 'BC unavailable' });

        expect(mtUpdateMock).not.toHaveBeenCalled();
    });

    it('only deletes templates belonging to the requesting store', async () => {
        mtFindFirstMock.mockResolvedValue(null); // returns null when storeHash filter excludes it

        await expect(deleteMerchantTemplate('other-store', 1, ACCESS))
            .rejects.toMatchObject({ status: 404 });
    });
});
