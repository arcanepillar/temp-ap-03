import { afterEach, describe, expect, it, vi } from 'vitest';

// ── Mocks ─────────────────────────────────────────────────────────────────────

const {
    wtFindManyMock, wtFindUniqueMock, wtCreateMock, wtUpdateMock, wtDeleteMock,
    wcFindManyMock, wcCreateMock, wcUpdateMock, wcDeleteMock,
} = vi.hoisted(() => ({
    wtFindManyMock: vi.fn(),
    wtFindUniqueMock: vi.fn(),
    wtCreateMock: vi.fn(),
    wtUpdateMock: vi.fn(),
    wtDeleteMock: vi.fn(),
    wcFindManyMock: vi.fn(),
    wcCreateMock: vi.fn(),
    wcUpdateMock: vi.fn(),
    wcDeleteMock: vi.fn(),
}));

vi.mock('../lib/prisma', () => ({
    default: {
        widgetTemplate: {
            findMany: wtFindManyMock,
            findUnique: wtFindUniqueMock,
            create: wtCreateMock,
            update: wtUpdateMock,
            delete: wtDeleteMock,
        },
        widgetConfig: {
            findMany: wcFindManyMock,
            create: wcCreateMock,
            update: wcUpdateMock,
            delete: wcDeleteMock,
        },
    },
}));

import {
    listWidgetTemplates,
    getWidgetTemplate,
    createWidgetTemplate,
    updateWidgetTemplate,
    deleteWidgetTemplate,
    listWidgetConfigs,
    createWidgetConfig,
    updateWidgetConfig,
    deleteWidgetConfig,
} from '../lib/services/admin-templates';

// ── Fixtures ──────────────────────────────────────────────────────────────────

function makeTemplate(overrides: Record<string, unknown> = {}) {
    return {
        id: 1, name: 'Banner', slug: 'banner', description: null,
        thumbnailUrl: null, minTier: 'free', isActive: true,
        version: 1,
        versionNotes: null,
        compatibilityLevel: 'safe',
        templateHtml: '<div>{{heading}}</div>',
        templateCss: null,
        templateJs: null,
        storefrontApiQuery: null,
        schema: null,
        createdAt: new Date(), updatedAt: new Date(),
        ...overrides,
    };
}

function makeConfig(overrides: Record<string, unknown> = {}) {
    return {
        id: 1, widgetTemplateId: 1, name: 'Default', description: null,
        previewImageUrl: null, configJson: {}, styleJson: null, isActive: true,
        ...overrides,
    };
}

// ── Widget Template CRUD ──────────────────────────────────────────────────────

describe('listWidgetTemplates', () => {
    afterEach(() => vi.resetAllMocks());

    it('returns all templates ordered by createdAt desc', async () => {
        wtFindManyMock.mockResolvedValue([makeTemplate()]);
        const result = await listWidgetTemplates();
        expect(wtFindManyMock).toHaveBeenCalledWith(
            expect.objectContaining({ orderBy: { createdAt: 'desc' } }),
        );
        expect(result).toHaveLength(1);
    });
});

describe('getWidgetTemplate', () => {
    afterEach(() => vi.resetAllMocks());

    it('fetches by id', async () => {
        wtFindUniqueMock.mockResolvedValue(makeTemplate());
        await getWidgetTemplate(1);
        expect(wtFindUniqueMock).toHaveBeenCalledWith({ where: { id: 1 } });
    });

    it('returns null when not found', async () => {
        wtFindUniqueMock.mockResolvedValue(null);
        expect(await getWidgetTemplate(99)).toBeNull();
    });
});

describe('createWidgetTemplate', () => {
    afterEach(() => vi.resetAllMocks());

    it('passes all fields to Prisma create', async () => {
        const schema = [{ type: 'text', id: 'heading', label: 'Heading' }];
        wtCreateMock.mockResolvedValue(makeTemplate());
        await createWidgetTemplate({
            name: 'Banner',
            slug: 'banner',
            description: 'Hero banner',
            thumbnailUrl: 'https://img.example.com/banner.png',
            minTier: 'free',
            isActive: true,
            versionNotes: 'Improved spacing.',
            compatibilityLevel: 'review',
            templateHtml: '<section>{{heading}}</section>',
            templateCss: '.banner { color: red; }',
            templateJs: 'console.log("banner");',
            storefrontApiQuery: 'query Storefront { site { settings { storeName } } }',
            schema,
        });

        const data = wtCreateMock.mock.calls[0][0].data;
        expect(data).toMatchObject({
            name: 'Banner',
            slug: 'banner',
            description: 'Hero banner',
            thumbnailUrl: 'https://img.example.com/banner.png',
            minTier: 'free',
            isActive: true,
            versionNotes: 'Improved spacing.',
            compatibilityLevel: 'review',
            templateHtml: '<section>{{heading}}</section>',
            templateCss: '.banner { color: red; }',
            templateJs: 'console.log("banner");',
            storefrontApiQuery: 'query Storefront { site { settings { storeName } } }',
        });
        expect(data.schema).toEqual(schema);
    });
});

describe('updateWidgetTemplate', () => {
    afterEach(() => vi.resetAllMocks());

    it('updates only the provided fields', async () => {
        wtUpdateMock.mockResolvedValue(makeTemplate({ isActive: false }));
        await updateWidgetTemplate(1, { isActive: false });
        expect(wtUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
            where: { id: 1 },
            data: { isActive: false },
        }));
    });

    it('increments version by .01 when a BigCommerce-facing template field changes', async () => {
        wtFindUniqueMock.mockResolvedValue(makeTemplate({ templateHtml: '<div>Old</div>' }));
        wtUpdateMock.mockResolvedValue(makeTemplate({ templateHtml: '<div>New</div>', version: 1.01 }));

        await updateWidgetTemplate(1, { templateHtml: '<div>New</div>' });

        expect(wtUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ version: { increment: 0.01 } }),
        }));
    });

    it('does not increment version when a provided template field is unchanged', async () => {
        wtFindUniqueMock.mockResolvedValue(makeTemplate({ name: 'Banner' }));
        wtUpdateMock.mockResolvedValue(makeTemplate({ name: 'Banner' }));

        await updateWidgetTemplate(1, { name: 'Banner' });

        const data = wtUpdateMock.mock.calls[0][0].data;
        expect(data).not.toHaveProperty('version');
    });
});

describe('deleteWidgetTemplate', () => {
    afterEach(() => vi.resetAllMocks());

    it('deletes by id', async () => {
        wtDeleteMock.mockResolvedValue(undefined);
        await deleteWidgetTemplate(1);
        expect(wtDeleteMock).toHaveBeenCalledWith({ where: { id: 1 } });
    });
});

// ── Widget Config CRUD ────────────────────────────────────────────────────────

describe('listWidgetConfigs', () => {
    afterEach(() => vi.resetAllMocks());

    it('filters by widgetTemplateId', async () => {
        wcFindManyMock.mockResolvedValue([]);
        await listWidgetConfigs(5);
        expect(wcFindManyMock).toHaveBeenCalledWith(
            expect.objectContaining({ where: { widgetTemplateId: 5 } }),
        );
    });
});

describe('createWidgetConfig', () => {
    afterEach(() => vi.resetAllMocks());

    it('creates with provided fields', async () => {
        wcCreateMock.mockResolvedValue(makeConfig());
        await createWidgetConfig({ widgetTemplateId: 1, name: 'Default', configJson: {}, isActive: true });
        expect(wcCreateMock).toHaveBeenCalledWith(
            expect.objectContaining({ data: expect.objectContaining({ name: 'Default', widgetTemplateId: 1 }) }),
        );
    });

    it('uses Prisma.DbNull when styleJson is null', async () => {
        wcCreateMock.mockResolvedValue(makeConfig());
        await createWidgetConfig({ widgetTemplateId: 1, name: 'Default', configJson: {}, styleJson: null, isActive: true });
        const data = wcCreateMock.mock.calls[0][0].data;
        // Prisma.DbNull is a symbol/object — verify it is not JS null
        expect(data.styleJson).not.toBeNull();
        expect(typeof data.styleJson).toBe('object');
    });

    it('preserves the styleJson object when provided', async () => {
        wcCreateMock.mockResolvedValue(makeConfig({ styleJson: { color: 'red' } }));
        await createWidgetConfig({
            widgetTemplateId: 1, name: 'Default', configJson: {},
            styleJson: { color: 'red' }, isActive: true,
        });
        const data = wcCreateMock.mock.calls[0][0].data;
        expect(data.styleJson).toEqual({ color: 'red' });
    });
});

describe('updateWidgetConfig', () => {
    afterEach(() => vi.resetAllMocks());

    it('omits styleJson from the update when not provided', async () => {
        wcUpdateMock.mockResolvedValue(makeConfig());
        await updateWidgetConfig(1, { name: 'Renamed' });
        const data = wcUpdateMock.mock.calls[0][0].data;
        expect(data).not.toHaveProperty('styleJson');
    });

    it('uses Prisma.DbNull when styleJson is explicitly set to null', async () => {
        wcUpdateMock.mockResolvedValue(makeConfig());
        await updateWidgetConfig(1, { styleJson: null });
        const data = wcUpdateMock.mock.calls[0][0].data;
        expect(data.styleJson).not.toBeNull();
        expect(typeof data.styleJson).toBe('object');
    });
});

describe('deleteWidgetConfig', () => {
    afterEach(() => vi.resetAllMocks());

    it('deletes by id', async () => {
        wcDeleteMock.mockResolvedValue(undefined);
        await deleteWidgetConfig(3);
        expect(wcDeleteMock).toHaveBeenCalledWith({ where: { id: 3 } });
    });
});
