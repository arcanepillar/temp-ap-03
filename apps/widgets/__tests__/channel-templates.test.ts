import { afterEach, describe, expect, it, vi } from 'vitest';

// ── Mocks ─────────────────────────────────────────────────────────────────────

const {
    wtFindManyMock, wtFindUniqueMock,
    swtFindUniqueMock, swtCreateMock, swtDeleteMock, swtUpdateMock,
    ctCountMock, ctFindUniqueMock, ctUpsertMock,
    bcDeleteMock, bcGetMock, bcPostMock, bcPutMock,
} = vi.hoisted(() => ({
    wtFindManyMock: vi.fn(),
    wtFindUniqueMock: vi.fn(),
    swtFindUniqueMock: vi.fn(),
    swtCreateMock: vi.fn(),
    swtDeleteMock: vi.fn(),
    swtUpdateMock: vi.fn(),
    ctCountMock: vi.fn(),
    ctFindUniqueMock: vi.fn(),
    ctUpsertMock: vi.fn(),
    bcDeleteMock: vi.fn(),
    bcGetMock: vi.fn(),
    bcPostMock: vi.fn(),
    bcPutMock: vi.fn(),
}));

vi.mock('../lib/prisma', () => ({
    default: {
        widgetTemplate: { findMany: wtFindManyMock, findUnique: wtFindUniqueMock },
        storeWidgetTemplate: {
            findUnique: swtFindUniqueMock,
            create: swtCreateMock,
            delete: swtDeleteMock,
            update: swtUpdateMock,
        },
        channelTemplate: { count: ctCountMock, findUnique: ctFindUniqueMock, upsert: ctUpsertMock },
    },
}));

vi.mock('../lib/auth', () => ({
    bigcommerceClient: vi.fn(() => ({ delete: bcDeleteMock, get: bcGetMock, post: bcPostMock, put: bcPutMock })),
}));

import {
    listTemplatesForChannel,
    enableTemplate,
    disableTemplate,
    updateStoreWidgetTemplate,
} from '../lib/services/channel-templates';

// ── Fixtures ──────────────────────────────────────────────────────────────────

const STORE = 'store1';
const CHANNEL = 1;
const ACCESS_TOKEN = 'tok';

function makeTemplate(overrides: Record<string, unknown> = {}) {
    return {
        id: 1, name: 'Banner', slug: 'banner',
        description: null, thumbnailUrl: null,
        minTier: 'free', isActive: true, version: 1,
        versionNotes: null,
        compatibilityLevel: 'safe',
        templateHtml: '<div>{{heading}}</div>',
        templateCss: null,
        templateJs: null,
        storefrontApiQuery: null,
        schema: null,
        createdAt: new Date(), updatedAt: new Date(),
        configs: [],
        channelTemplates: [],
        storeInstances: [],
        ...overrides,
    };
}

function makeChannelTemplate(enabled: boolean) {
    return { id: 1, storeHash: STORE, channelId: CHANNEL, widgetTemplateId: 1, enabled };
}

// ── listTemplatesForChannel ───────────────────────────────────────────────────

describe('listTemplatesForChannel', () => {
    afterEach(() => vi.resetAllMocks());

    it('marks a template as locked when its minTier exceeds the store tier', async () => {
        wtFindManyMock.mockResolvedValue([makeTemplate({ minTier: 'pro' })]);

        const [t] = await listTemplatesForChannel(STORE, CHANNEL, 'free');

        expect(t.locked).toBe(true);
    });

    it('marks a template as unlocked when the store tier meets the requirement', async () => {
        wtFindManyMock.mockResolvedValue([makeTemplate({ minTier: 'pro' })]);

        const [t] = await listTemplatesForChannel(STORE, CHANNEL, 'pro');

        expect(t.locked).toBe(false);
    });

    it('marks a template as unlocked when a higher tier meets a lower requirement', async () => {
        wtFindManyMock.mockResolvedValue([makeTemplate({ minTier: 'starter' })]);

        const [t] = await listTemplatesForChannel(STORE, CHANNEL, 'plus');

        expect(t.locked).toBe(false);
    });

    it('reflects enabled=true when the channel template is enabled', async () => {
        wtFindManyMock.mockResolvedValue([
            makeTemplate({ channelTemplates: [makeChannelTemplate(true)] }),
        ]);

        const [t] = await listTemplatesForChannel(STORE, CHANNEL, 'free');

        expect(t.enabled).toBe(true);
    });

    it('flags an enabled template when the store version is behind the source version', async () => {
        wtFindManyMock.mockResolvedValue([
            makeTemplate({
                version: 3,
                channelTemplates: [makeChannelTemplate(true)],
                storeInstances: [{ id: 1, storeHash: STORE, widgetTemplateId: 1, bcTemplateUuid: 'uuid', version: 2 }],
            }),
        ]);

        const [t] = await listTemplatesForChannel(STORE, CHANNEL, 'free');

        expect(t.storeVersion).toBe(2);
        expect(t.updateAvailable).toBe(true);
    });

    it('does not flag updates for disabled templates even when a store UUID exists', async () => {
        wtFindManyMock.mockResolvedValue([
            makeTemplate({
                version: 3,
                channelTemplates: [makeChannelTemplate(false)],
                storeInstances: [{ id: 1, storeHash: STORE, widgetTemplateId: 1, bcTemplateUuid: 'uuid', version: 2 }],
            }),
        ]);

        const [t] = await listTemplatesForChannel(STORE, CHANNEL, 'free');

        expect(t.updateAvailable).toBe(false);
    });

    it('reflects enabled=false when no channel template row exists', async () => {
        wtFindManyMock.mockResolvedValue([makeTemplate({ channelTemplates: [] })]);

        const [t] = await listTemplatesForChannel(STORE, CHANNEL, 'free');

        expect(t.enabled).toBe(false);
    });

    it('sums placement counts across active configs', async () => {
        wtFindManyMock.mockResolvedValue([
            makeTemplate({
                configs: [
                    { id: 10, name: 'Default', _count: { placements: 2 } },
                    { id: 11, name: 'Compact', _count: { placements: 1 } },
                ],
            }),
        ]);

        const [t] = await listTemplatesForChannel(STORE, CHANNEL, 'free');

        expect(t.placementCount).toBe(3);
        expect(t.configs[0]).not.toHaveProperty('_count');
    });

    it('omits channelTemplates from the output (set to undefined so it is excluded from JSON)', async () => {
        wtFindManyMock.mockResolvedValue([
            makeTemplate({ channelTemplates: [makeChannelTemplate(true)] }),
        ]);

        const [t] = await listTemplatesForChannel(STORE, CHANNEL, 'free');

        // The service shadows channelTemplates with undefined so it is dropped
        // by JSON.stringify and not visible to API consumers.
        expect(t.channelTemplates).toBeUndefined();
    });

    it('treats unknown store tier as free (most restrictive)', async () => {
        wtFindManyMock.mockResolvedValue([makeTemplate({ minTier: 'starter' })]);

        const [t] = await listTemplatesForChannel(STORE, CHANNEL, 'unknown_tier');

        expect(t.locked).toBe(true);
    });
});

// ── enableTemplate ────────────────────────────────────────────────────────────

describe('enableTemplate', () => {
    afterEach(() => vi.resetAllMocks());

    it('throws 404 when the widget template does not exist', async () => {
        wtFindUniqueMock.mockResolvedValue(null);

        await expect(enableTemplate(STORE, CHANNEL, 99, ACCESS_TOKEN, 'free'))
            .rejects.toMatchObject({ status: 404 });
    });

    it('provisions the BC template on first enable and stores the UUID', async () => {
        wtFindUniqueMock.mockResolvedValue(makeTemplate());
        swtFindUniqueMock.mockResolvedValue(null); // not yet provisioned
        bcPostMock.mockResolvedValue({ data: { uuid: 'bc-uuid-1' } });
        swtCreateMock.mockResolvedValue({ id: 1, storeHash: STORE, widgetTemplateId: 1, bcTemplateUuid: 'bc-uuid-1' });
        ctUpsertMock.mockResolvedValue(makeChannelTemplate(true));
        ctCountMock.mockResolvedValue(0); // below the free-tier limit of 2

        await enableTemplate(STORE, CHANNEL, 1, ACCESS_TOKEN, 'free');

        expect(bcPostMock).toHaveBeenCalledWith('/content/widget-templates', {
            name: 'Banner',
            template: '<div>{{heading}}</div>',
            channel_id: CHANNEL,
        });
        expect(swtCreateMock).toHaveBeenCalledWith(
            expect.objectContaining({ data: expect.objectContaining({ bcTemplateUuid: 'bc-uuid-1', version: 1 }) }),
        );
    });

    it('reuses the existing BC UUID without calling BC post when already provisioned and BC confirms UUID', async () => {
        wtFindUniqueMock.mockResolvedValue(makeTemplate());
        swtFindUniqueMock.mockResolvedValue({ id: 1, storeHash: STORE, widgetTemplateId: 1, bcTemplateUuid: 'existing-uuid' });
        // BC GET confirms the template still exists.
        bcGetMock.mockResolvedValue({ data: { uuid: 'existing-uuid' } });
        ctUpsertMock.mockResolvedValue(makeChannelTemplate(true));
        ctCountMock.mockResolvedValue(0);

        await enableTemplate(STORE, CHANNEL, 1, ACCESS_TOKEN, 'free');

        expect(bcPostMock).not.toHaveBeenCalled();
    });

    it('re-provisions when BC returns 404 for the stored UUID (stale row)', async () => {
        wtFindUniqueMock.mockResolvedValue(makeTemplate());
        swtFindUniqueMock.mockResolvedValue({ id: 1, storeHash: STORE, widgetTemplateId: 1, bcTemplateUuid: 'stale-uuid' });
        // BC GET 404 — template was deleted externally.
        bcGetMock.mockRejectedValue(Object.assign(new Error('not found'), { status: 404 }));
        swtDeleteMock.mockResolvedValue(undefined);
        bcPostMock.mockResolvedValue({ data: { uuid: 'new-uuid' } });
        swtCreateMock.mockResolvedValue({ id: 2, storeHash: STORE, widgetTemplateId: 1, bcTemplateUuid: 'new-uuid' });
        ctUpsertMock.mockResolvedValue(makeChannelTemplate(true));
        ctCountMock.mockResolvedValue(0);

        await enableTemplate(STORE, CHANNEL, 1, ACCESS_TOKEN, 'free');

        expect(swtDeleteMock).toHaveBeenCalled();
        expect(bcPostMock).toHaveBeenCalled();
    });

    it('upserts the channel template with enabled=true', async () => {
        wtFindUniqueMock.mockResolvedValue(makeTemplate());
        swtFindUniqueMock.mockResolvedValue({ id: 1, storeHash: STORE, widgetTemplateId: 1, bcTemplateUuid: 'uuid' });
        // BC GET confirms the template still exists.
        bcGetMock.mockResolvedValue({ data: { uuid: 'uuid' } });
        ctUpsertMock.mockResolvedValue(makeChannelTemplate(true));
        ctCountMock.mockResolvedValue(0);

        await enableTemplate(STORE, CHANNEL, 1, ACCESS_TOKEN, 'free');

        expect(ctUpsertMock).toHaveBeenCalledWith(expect.objectContaining({
            create: expect.objectContaining({ enabled: true }),
            update: expect.objectContaining({ enabled: true }),
        }));
    });
});

// ── updateStoreWidgetTemplate ────────────────────────────────────────────────

describe('updateStoreWidgetTemplate', () => {
    afterEach(() => vi.resetAllMocks());

    it('pushes the current template payload to BC and records the latest version', async () => {
        wtFindUniqueMock.mockResolvedValue(makeTemplate({ version: 3, templateHtml: '<section>{{heading}}</section>' }));
        ctFindUniqueMock.mockResolvedValue(makeChannelTemplate(true));
        swtFindUniqueMock.mockResolvedValue({
            id: 1,
            storeHash: STORE,
            widgetTemplateId: 1,
            bcTemplateUuid: 'bc-uuid-1',
            version: 2,
        });
        bcPutMock.mockResolvedValue({});
        swtUpdateMock.mockResolvedValue({
            id: 1,
            storeHash: STORE,
            widgetTemplateId: 1,
            bcTemplateUuid: 'bc-uuid-1',
            version: 3,
        });

        await updateStoreWidgetTemplate(STORE, CHANNEL, 1, ACCESS_TOKEN, { createNewVersion: true });

        expect(bcPutMock).toHaveBeenCalledWith('/content/widget-templates/bc-uuid-1', {
            name: 'Banner',
            template: '<section>{{heading}}</section>',
            create_new_version: true,
        });
        expect(swtUpdateMock).toHaveBeenCalledWith({
            where: { storeHash_widgetTemplateId: { storeHash: STORE, widgetTemplateId: 1 } },
            data: {
                version: 3,
                lastUpdateAttemptAt: expect.any(Date),
                lastUpdateError: null,
            },
        });
    });

    it('does not call BC when the store template is already current', async () => {
        wtFindUniqueMock.mockResolvedValue(makeTemplate({ version: 3 }));
        ctFindUniqueMock.mockResolvedValue(makeChannelTemplate(true));
        swtFindUniqueMock.mockResolvedValue({
            id: 1,
            storeHash: STORE,
            widgetTemplateId: 1,
            bcTemplateUuid: 'bc-uuid-1',
            version: 3,
        });

        await updateStoreWidgetTemplate(STORE, CHANNEL, 1, ACCESS_TOKEN);

        expect(bcPutMock).not.toHaveBeenCalled();
        expect(swtUpdateMock).not.toHaveBeenCalled();
    });

    it('throws 409 when the template is not enabled for the channel', async () => {
        wtFindUniqueMock.mockResolvedValue(makeTemplate({ version: 3 }));
        ctFindUniqueMock.mockResolvedValue(makeChannelTemplate(false));

        await expect(updateStoreWidgetTemplate(STORE, CHANNEL, 1, ACCESS_TOKEN))
            .rejects.toMatchObject({ status: 409 });

        expect(bcPutMock).not.toHaveBeenCalled();
    });

    it('records retry metadata when the BC update fails', async () => {
        wtFindUniqueMock.mockResolvedValue(makeTemplate({ version: 3 }));
        ctFindUniqueMock.mockResolvedValue(makeChannelTemplate(true));
        swtFindUniqueMock.mockResolvedValue({
            id: 1,
            storeHash: STORE,
            widgetTemplateId: 1,
            bcTemplateUuid: 'bc-uuid-1',
            version: 2,
        });
        bcPutMock.mockRejectedValue(new Error('BC update rejected'));
        swtUpdateMock.mockResolvedValue({
            id: 1,
            storeHash: STORE,
            widgetTemplateId: 1,
            bcTemplateUuid: 'bc-uuid-1',
            version: 2,
            lastUpdateError: 'BC update rejected',
        });

        await expect(updateStoreWidgetTemplate(STORE, CHANNEL, 1, ACCESS_TOKEN))
            .rejects.toMatchObject({ message: 'BC update rejected' });

        expect(swtUpdateMock).toHaveBeenCalledWith({
            where: { storeHash_widgetTemplateId: { storeHash: STORE, widgetTemplateId: 1 } },
            data: {
                lastUpdateAttemptAt: expect.any(Date),
                lastUpdateError: 'BC update rejected',
            },
        });
    });
});

// ── disableTemplate ───────────────────────────────────────────────────────────

describe('disableTemplate', () => {
    afterEach(() => vi.resetAllMocks());

    it('upserts the channel template with enabled=false', async () => {
        ctUpsertMock.mockResolvedValue(makeChannelTemplate(false));
        ctCountMock.mockResolvedValue(1);

        await disableTemplate(STORE, CHANNEL, 1, ACCESS_TOKEN);

        expect(ctUpsertMock).toHaveBeenCalledWith(expect.objectContaining({
            create: expect.objectContaining({ enabled: false }),
            update: expect.objectContaining({ enabled: false }),
        }));
    });

    it('keeps the BC template when another channel still has it enabled', async () => {
        ctUpsertMock.mockResolvedValue(makeChannelTemplate(false));
        ctCountMock.mockResolvedValue(1);

        await disableTemplate(STORE, CHANNEL, 1, ACCESS_TOKEN);

        expect(bcDeleteMock).not.toHaveBeenCalled();
        expect(swtDeleteMock).not.toHaveBeenCalled();
    });

    it('deletes the BC template when no channel remains enabled', async () => {
        ctUpsertMock.mockResolvedValue(makeChannelTemplate(false));
        ctCountMock.mockResolvedValue(0);
        swtFindUniqueMock.mockResolvedValue({
            id: 1,
            storeHash: STORE,
            widgetTemplateId: 1,
            bcTemplateUuid: 'bc-uuid-1',
        });
        bcDeleteMock.mockResolvedValue({});

        await disableTemplate(STORE, CHANNEL, 1, ACCESS_TOKEN);

        expect(bcDeleteMock).toHaveBeenCalledWith('/content/widget-templates/bc-uuid-1');
        expect(swtDeleteMock).toHaveBeenCalledWith({
            where: { storeHash_widgetTemplateId: { storeHash: STORE, widgetTemplateId: 1 } },
        });
    });

    it('removes the local store template row if the BC template is already gone', async () => {
        ctUpsertMock.mockResolvedValue(makeChannelTemplate(false));
        ctCountMock.mockResolvedValue(0);
        swtFindUniqueMock.mockResolvedValue({
            id: 1,
            storeHash: STORE,
            widgetTemplateId: 1,
            bcTemplateUuid: 'bc-uuid-1',
        });
        bcDeleteMock.mockRejectedValue(Object.assign(new Error('not found'), { response: { status: 404 } }));

        await disableTemplate(STORE, CHANNEL, 1, ACCESS_TOKEN);

        expect(swtDeleteMock).toHaveBeenCalledWith({
            where: { storeHash_widgetTemplateId: { storeHash: STORE, widgetTemplateId: 1 } },
        });
    });

    it('keeps local state enabled when the BC delete fails', async () => {
        ctUpsertMock.mockResolvedValue(makeChannelTemplate(false));
        ctCountMock.mockResolvedValue(0);
        swtFindUniqueMock.mockResolvedValue({
            id: 1,
            storeHash: STORE,
            widgetTemplateId: 1,
            bcTemplateUuid: 'bc-uuid-1',
        });
        bcDeleteMock.mockRejectedValue(Object.assign(new Error('rate limited'), { response: { status: 429 } }));

        await expect(disableTemplate(STORE, CHANNEL, 1, ACCESS_TOKEN))
            .rejects.toMatchObject({ message: 'rate limited' });

        expect(swtDeleteMock).not.toHaveBeenCalled();
        expect(ctUpsertMock).not.toHaveBeenCalled();
    });
});
