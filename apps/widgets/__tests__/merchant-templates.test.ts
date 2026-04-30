import { afterEach, describe, expect, it, vi } from 'vitest';

// ── Mocks ─────────────────────────────────────────────────────────────────────

const {
    mtFindManyMock, mtCreateMock, mtFindFirstMock, mtUpdateMock, mtDeleteMock,
    bcGetMock, bcPostMock, bcPutMock, bcDeleteMock,
} = vi.hoisted(() => ({
    mtFindManyMock: vi.fn(),
    mtCreateMock: vi.fn(),
    mtFindFirstMock: vi.fn(),
    mtUpdateMock: vi.fn(),
    mtDeleteMock: vi.fn(),
    bcGetMock: vi.fn(),
    bcPostMock: vi.fn(),
    bcPutMock: vi.fn(),
    bcDeleteMock: vi.fn(),
}));

vi.mock('../lib/prisma', () => ({
    default: {
        merchantWidgetTemplate: {
            findMany: mtFindManyMock,
            create: mtCreateMock,
            findFirst: mtFindFirstMock,
            update: mtUpdateMock,
            delete: mtDeleteMock,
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

        expect(mtFindManyMock).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { storeHash: STORE, isActive: true },
                include: expect.objectContaining({
                    _count: expect.any(Object),
                }),
            }),
        );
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
        mtCreateMock.mockResolvedValue(makeMerchantTemplate({ bcTemplateUuid: 'new-bc-uuid' }));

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
        mtCreateMock.mockResolvedValue(makeMerchantTemplate({ description: 'Cool widget' }));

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
});

// ── updateMerchantTemplate ───────────────────────────────────────────────────

describe('updateMerchantTemplate', () => {
    afterEach(() => vi.resetAllMocks());

    it('puts a new BC template version and updates local metadata', async () => {
        mtFindFirstMock.mockResolvedValue(makeMerchantTemplate());
        mtUpdateMock.mockResolvedValue(makeMerchantTemplate({ name: 'Updated', description: 'New desc' }));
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
            data: { name: 'Updated', description: 'New desc' },
        });
        expect(result.name).toBe('Updated');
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

    it('deletes the BC template then removes the local row', async () => {
        mtFindFirstMock.mockResolvedValue(makeMerchantTemplate());
        bcDeleteMock.mockResolvedValue({});
        mtDeleteMock.mockResolvedValue(undefined);

        await deleteMerchantTemplate(STORE, 1, ACCESS);

        expect(bcDeleteMock).toHaveBeenCalledWith('/content/widget-templates/bc-mt-uuid');
        expect(mtDeleteMock).toHaveBeenCalledWith({ where: { id: 1 } });
    });

    it('still removes the local row when the BC delete fails', async () => {
        mtFindFirstMock.mockResolvedValue(makeMerchantTemplate());
        bcDeleteMock.mockRejectedValue(new Error('BC 404'));
        mtDeleteMock.mockResolvedValue(undefined);

        await expect(deleteMerchantTemplate(STORE, 1, ACCESS)).resolves.toBeUndefined();

        expect(mtDeleteMock).toHaveBeenCalled();
    });

    it('only deletes templates belonging to the requesting store', async () => {
        mtFindFirstMock.mockResolvedValue(null); // returns null when storeHash filter excludes it

        await expect(deleteMerchantTemplate('other-store', 1, ACCESS))
            .rejects.toMatchObject({ status: 404 });
    });
});
