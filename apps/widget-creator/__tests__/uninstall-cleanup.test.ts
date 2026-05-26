import { afterEach, describe, expect, it, vi } from 'vitest';

const {
    transactionMock,
    storeUpdateManyMock,
    storeUserDeleteManyMock,
    widgetPlacementDeleteManyMock,
    merchantWidgetTemplateDeleteManyMock,
} = vi.hoisted(() => ({
    transactionMock: vi.fn(async (operations: unknown[]) => operations),
    storeUpdateManyMock: vi.fn(),
    storeUserDeleteManyMock: vi.fn(),
    widgetPlacementDeleteManyMock: vi.fn(),
    merchantWidgetTemplateDeleteManyMock: vi.fn(),
}));

vi.mock('../lib/encryption', () => ({
    encryptAccessToken: vi.fn((t: string) => `enc:${t}`),
    decryptAccessToken: vi.fn((t: string) => t.replace('enc:', '')),
}));

vi.mock('../lib/prisma', () => ({
    default: {
        $transaction: transactionMock,
        store: {
            updateMany: storeUpdateManyMock,
        },
        storeUser: {
            deleteMany: storeUserDeleteManyMock,
        },
        widgetPlacement: {
            deleteMany: widgetPlacementDeleteManyMock,
        },
        merchantWidgetTemplate: {
            deleteMany: merchantWidgetTemplateDeleteManyMock,
        },
    },
}));

import db from '../lib/db';

describe('revokeStore', () => {
    afterEach(() => vi.resetAllMocks());

    it('revokes access and deletes store-scoped widget app data without deleting billing history', async () => {
        await db.revokeStore({
            context: 'stores/store1',
            user: { id: 1, email: 'owner@example.com' },
        });

        expect(widgetPlacementDeleteManyMock).toHaveBeenCalledWith({ where: { storeHash: 'store1' } });
        expect(merchantWidgetTemplateDeleteManyMock).toHaveBeenCalledWith({ where: { storeHash: 'store1' } });
        expect(storeUserDeleteManyMock).toHaveBeenCalledWith({ where: { storeHash: 'store1' } });
        expect(storeUpdateManyMock).toHaveBeenCalledWith(expect.objectContaining({
            where: { storeHash: 'store1' },
            data: expect.objectContaining({
                accessToken: null,
                adminId: null,
                scope: null,
                uninstalledAt: expect.any(Date),
            }),
        }));
        expect(transactionMock).toHaveBeenCalledTimes(1);
    });
});
