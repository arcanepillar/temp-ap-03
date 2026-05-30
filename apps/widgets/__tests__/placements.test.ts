import { afterEach, describe, expect, it, vi } from 'vitest';

// ── Mocks ─────────────────────────────────────────────────────────────────────

const {
    wpCreateMock, wpFindFirstMock, wpFindManyMock,
    wpUpdateMock, wpUpdateManyMock, wpDeleteMock,
    wcFindUniqueMock,
    mtFindFirstMock,
    transactionMock,
    bcPostMock, bcDeleteMock,
} = vi.hoisted(() => ({
    wpCreateMock: vi.fn(),
    wpFindFirstMock: vi.fn(),
    wpFindManyMock: vi.fn(),
    wpUpdateMock: vi.fn(),
    wpUpdateManyMock: vi.fn(),
    wpDeleteMock: vi.fn(),
    wcFindUniqueMock: vi.fn(),
    mtFindFirstMock: vi.fn(),
    transactionMock: vi.fn(),
    bcPostMock: vi.fn(),
    bcDeleteMock: vi.fn(),
}));

vi.mock('../lib/prisma', () => ({
    default: {
        widgetPlacement: {
            create: wpCreateMock,
            findFirst: wpFindFirstMock,
            findMany: wpFindManyMock,
            update: wpUpdateMock,
            updateMany: wpUpdateManyMock,
            delete: wpDeleteMock,
        },
        widgetConfig: { findUnique: wcFindUniqueMock },
        merchantWidgetTemplate: { findFirst: mtFindFirstMock },
        $transaction: transactionMock,
    },
}));

vi.mock('../lib/auth', () => ({
    bigcommerceClient: vi.fn(() => ({ post: bcPostMock, delete: bcDeleteMock })),
}));

import {
    createPlacement,
    updatePlacement,
    deletePlacement,
    copyPlacementToChannel,
    reorderPlacements,
} from '../lib/services/placements';

// ── Fixtures ──────────────────────────────────────────────────────────────────

const STORE = 'store1';
const ACCESS = 'tok';

function makePlacement(overrides: Record<string, unknown> = {}) {
    return {
        id: 1, storeHash: STORE, channelId: 1,
        pageTemplate: 'pages/home', entityId: null, regionName: 'header',
        sortOrder: 0, label: null, overrideJson: null,
        bcPlacementUuid: 'pl-uuid-1',
        widgetConfigId: 1, merchantWidgetTemplateId: null,
        createdAt: new Date(), updatedAt: new Date(),
        ...overrides,
    };
}

function makeConfigWithInstance(bcTemplateUuid: string | null) {
    return {
        id: 1, widgetTemplateId: 1, name: 'Default', isActive: true,
        template: {
            storeInstances: bcTemplateUuid
                ? [{ id: 1, storeHash: STORE, widgetTemplateId: 1, bcTemplateUuid }]
                : [],
        },
    };
}

const CREATE_INPUT = {
    channelId: 1, pageTemplate: 'pages/home', regionName: 'header',
    widgetConfigId: 1,
};

// ── createPlacement ───────────────────────────────────────────────────────────

describe('createPlacement', () => {
    afterEach(() => vi.resetAllMocks());

    it('throws 400 when no source (widgetConfigId or merchantWidgetTemplateId) is provided', async () => {
        await expect(createPlacement(STORE, ACCESS, {
            channelId: 1, pageTemplate: 'pages/home', regionName: 'header',
        })).rejects.toMatchObject({ status: 400 });
    });

    it('throws 400 when both widgetConfigId and merchantWidgetTemplateId are set', async () => {
        await expect(createPlacement(STORE, ACCESS, {
            channelId: 1, pageTemplate: 'pages/home', regionName: 'header',
            widgetConfigId: 1, merchantWidgetTemplateId: 2,
        })).rejects.toMatchObject({ status: 400 });
    });

    it('throws 404 when the widget config does not exist', async () => {
        wcFindUniqueMock.mockResolvedValue(null);

        await expect(createPlacement(STORE, ACCESS, CREATE_INPUT))
            .rejects.toMatchObject({ status: 404 });
    });

    it('throws 409 when the template has not been provisioned for the store', async () => {
        wcFindUniqueMock.mockResolvedValue(makeConfigWithInstance(null));

        await expect(createPlacement(STORE, ACCESS, CREATE_INPUT))
            .rejects.toMatchObject({ status: 409 });
    });

    it('calls BC widgets then placements API and stores both UUIDs', async () => {
        wcFindUniqueMock.mockResolvedValue(makeConfigWithInstance('tmpl-uuid'));
        // First call → widget instance creation; second call → placement creation.
        bcPostMock
            .mockResolvedValueOnce({ data: { uuid: 'widget-uuid-new' } })
            .mockResolvedValueOnce({ data: { uuid: 'pl-uuid-new' } });
        wpCreateMock.mockResolvedValue(makePlacement({ bcWidgetUuid: 'widget-uuid-new', bcPlacementUuid: 'pl-uuid-new' }));

        const result = await createPlacement(STORE, ACCESS, CREATE_INPUT);

        expect(bcPostMock).toHaveBeenNthCalledWith(1, '/content/widgets', expect.objectContaining({
            widget_template_uuid: 'tmpl-uuid',
        }));
        expect(bcPostMock).toHaveBeenNthCalledWith(2, '/content/placements', expect.objectContaining({
            widget_uuid: 'widget-uuid-new',
            template_file: 'pages/home',
            region: 'header',
        }));
        expect(wpCreateMock).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ bcWidgetUuid: 'widget-uuid-new', bcPlacementUuid: 'pl-uuid-new' }),
        }));
        expect(result.bcPlacementUuid).toBe('pl-uuid-new');
    });

    it('resolves BC UUID from a merchant template when merchantWidgetTemplateId is set', async () => {
        mtFindFirstMock.mockResolvedValue({ id: 5, storeHash: STORE, bcTemplateUuid: 'mt-uuid' });
        bcPostMock
            .mockResolvedValueOnce({ data: { uuid: 'widget-uuid-mt' } })
            .mockResolvedValueOnce({ data: { uuid: 'pl-uuid-mt' } });
        wpCreateMock.mockResolvedValue(makePlacement({ bcPlacementUuid: 'pl-uuid-mt', widgetConfigId: null, merchantWidgetTemplateId: 5 }));

        await createPlacement(STORE, ACCESS, {
            channelId: 1, pageTemplate: 'pages/home', regionName: 'header',
            merchantWidgetTemplateId: 5,
        });

        expect(bcPostMock).toHaveBeenNthCalledWith(1, '/content/widgets', expect.objectContaining({
            widget_template_uuid: 'mt-uuid',
        }));
        expect(bcPostMock).toHaveBeenNthCalledWith(2, '/content/placements', expect.objectContaining({
            widget_uuid: 'widget-uuid-mt',
        }));
    });

    it('throws 404 when the merchant template is not found', async () => {
        mtFindFirstMock.mockResolvedValue(null);

        await expect(createPlacement(STORE, ACCESS, {
            channelId: 1, pageTemplate: 'pages/home', regionName: 'header',
            merchantWidgetTemplateId: 99,
        })).rejects.toMatchObject({ status: 404 });
    });
});

// ── updatePlacement ───────────────────────────────────────────────────────────

describe('updatePlacement', () => {
    afterEach(() => vi.resetAllMocks());

    it('throws 404 when the placement does not exist', async () => {
        wpFindFirstMock.mockResolvedValue(null);

        await expect(updatePlacement(STORE, 99, { label: 'x' }))
            .rejects.toMatchObject({ status: 404 });
    });

    it('updates only the provided fields', async () => {
        wpFindFirstMock.mockResolvedValue(makePlacement());
        wpUpdateMock.mockResolvedValue(makePlacement({ label: 'New label' }));

        await updatePlacement(STORE, 1, { label: 'New label' });

        const call = wpUpdateMock.mock.calls[0][0];
        expect(call.data).toHaveProperty('label', 'New label');
        expect(call.data).not.toHaveProperty('sortOrder');
    });
});

// ── deletePlacement ───────────────────────────────────────────────────────────

describe('deletePlacement', () => {
    afterEach(() => vi.resetAllMocks());

    it('throws 404 when the placement does not exist', async () => {
        wpFindFirstMock.mockResolvedValue(null);

        await expect(deletePlacement(STORE, 99, ACCESS))
            .rejects.toMatchObject({ status: 404 });
    });

    it('deletes the BC placement and widget before removing the local row', async () => {
        wpFindFirstMock.mockResolvedValue(makePlacement({ bcWidgetUuid: 'wgt-uuid-1', bcPlacementUuid: 'pl-uuid-1' }));
        bcDeleteMock.mockResolvedValue({});
        wpDeleteMock.mockResolvedValue(undefined);

        await deletePlacement(STORE, 1, ACCESS);

        expect(bcDeleteMock).toHaveBeenCalledWith('/content/placements/pl-uuid-1');
        expect(bcDeleteMock).toHaveBeenCalledWith('/content/widgets/wgt-uuid-1');
        expect(wpDeleteMock).toHaveBeenCalled();
    });

    it('still deletes the local row even when the BC delete fails', async () => {
        wpFindFirstMock.mockResolvedValue(makePlacement({ bcWidgetUuid: 'wgt-uuid-1' }));
        bcDeleteMock.mockRejectedValue(new Error('BC 404'));
        wpDeleteMock.mockResolvedValue(undefined);

        await expect(deletePlacement(STORE, 1, ACCESS)).resolves.toBeUndefined();

        expect(wpDeleteMock).toHaveBeenCalled();
    });

    it('skips BC placement delete when no bcPlacementUuid is stored, still tries widget delete', async () => {
        wpFindFirstMock.mockResolvedValue(makePlacement({ bcPlacementUuid: null, bcWidgetUuid: 'wgt-only' }));
        bcDeleteMock.mockResolvedValue({});
        wpDeleteMock.mockResolvedValue(undefined);

        await deletePlacement(STORE, 1, ACCESS);

        expect(bcDeleteMock).not.toHaveBeenCalledWith(expect.stringContaining('/content/placements'));
        expect(bcDeleteMock).toHaveBeenCalledWith('/content/widgets/wgt-only');
    });
});

// ── reorderPlacements ─────────────────────────────────────────────────────────

describe('reorderPlacements', () => {
    afterEach(() => vi.resetAllMocks());

    it('wraps all updates in a single transaction', async () => {
        transactionMock.mockResolvedValue([]);
        wpUpdateManyMock.mockResolvedValue({ count: 1 });

        await reorderPlacements(STORE, [3, 1, 2]);

        expect(transactionMock).toHaveBeenCalledTimes(1);
    });

    it('sets sortOrder 0,1,2... in the order of the provided ids', async () => {
        // Capture what gets passed to $transaction.
        transactionMock.mockImplementation(async (ops: unknown[]) => {
            for (const op of ops) await op;
            return [];
        });
        wpUpdateManyMock.mockResolvedValue({ count: 1 });

        await reorderPlacements(STORE, [10, 20, 30]);

        expect(wpUpdateManyMock).toHaveBeenNthCalledWith(1,
            expect.objectContaining({ where: { id: 10, storeHash: STORE }, data: { sortOrder: 0 } }),
        );
        expect(wpUpdateManyMock).toHaveBeenNthCalledWith(2,
            expect.objectContaining({ where: { id: 20, storeHash: STORE }, data: { sortOrder: 1 } }),
        );
        expect(wpUpdateManyMock).toHaveBeenNthCalledWith(3,
            expect.objectContaining({ where: { id: 30, storeHash: STORE }, data: { sortOrder: 2 } }),
        );
    });
});

// ── copyPlacementToChannel ────────────────────────────────────────────────────

describe('copyPlacementToChannel', () => {
    afterEach(() => vi.resetAllMocks());

    it('throws 404 when the source placement does not exist', async () => {
        wpFindFirstMock.mockResolvedValue(null);

        await expect(copyPlacementToChannel(STORE, 99, 2, ACCESS))
            .rejects.toMatchObject({ status: 404 });
    });

    it('creates the placement in the target channel', async () => {
        const src = makePlacement({ channelId: 1, label: 'Hero' });
        wpFindFirstMock.mockResolvedValue(src);
        // createPlacement: first BC call creates widget instance, second creates placement.
        wcFindUniqueMock.mockResolvedValue(makeConfigWithInstance('tmpl-uuid'));
        bcPostMock
            .mockResolvedValueOnce({ data: { uuid: 'wgt-copy-uuid' } })
            .mockResolvedValueOnce({ data: { uuid: 'pl-copy-uuid' } });
        wpCreateMock.mockResolvedValue(makePlacement({ channelId: 2, bcWidgetUuid: 'wgt-copy-uuid', bcPlacementUuid: 'pl-copy-uuid' }));

        const copy = await copyPlacementToChannel(STORE, 1, 2, ACCESS);

        expect(wpCreateMock).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ channelId: 2 }),
        }));
        expect(copy.bcPlacementUuid).toBe('pl-copy-uuid');
    });

    it('appends "(copy)" to the label of the source placement', async () => {
        const src = makePlacement({ label: 'Banner' });
        wpFindFirstMock.mockResolvedValue(src);
        wcFindUniqueMock.mockResolvedValue(makeConfigWithInstance('uuid'));
        bcPostMock
            .mockResolvedValueOnce({ data: { uuid: 'wgt-p2' } })
            .mockResolvedValueOnce({ data: { uuid: 'p2' } });
        wpCreateMock.mockResolvedValue(makePlacement({ label: 'Banner (copy)' }));

        await copyPlacementToChannel(STORE, 1, 2, ACCESS);

        expect(wpCreateMock).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ label: 'Banner (copy)' }),
        }));
    });
});
