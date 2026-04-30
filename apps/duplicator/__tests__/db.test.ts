import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ── Prisma mock ───────────────────────────────────────────────────────────────
// All Prisma calls in lib/db.ts go through the default export of lib/prisma.ts.
// Mock each model method individually so we can assert exact calls and set up
// controlled return values without touching a real database.

const {
    planUpsertMock,
    planUpdateMock,
    planUpdateManyMock,
    restorePointCreateMock,
    restorePointFindManyMock,
    restorePointFindUniqueMock,
    restorePointDeleteManyMock,
    transactionMock,
} = vi.hoisted(() => ({
    planUpsertMock: vi.fn(),
    planUpdateMock: vi.fn(),
    planUpdateManyMock: vi.fn(),
    restorePointCreateMock: vi.fn(),
    restorePointFindManyMock: vi.fn(),
    restorePointFindUniqueMock: vi.fn(),
    restorePointDeleteManyMock: vi.fn(),
    transactionMock: vi.fn(),
}));

// Encryption requires TOKEN_ENCRYPTION_KEY at module load; stub it out for db tests.
vi.mock('../lib/encryption', () => ({
    encryptAccessToken: vi.fn((t: string) => `enc:${t}`),
    decryptAccessToken: vi.fn((t: string) => t.replace('enc:', '')),
}));

vi.mock('../lib/prisma', () => ({
    default: {
        plan: {
            upsert: planUpsertMock,
            update: planUpdateMock,
            updateMany: planUpdateManyMock,
        },
        restorePoint: {
            create: restorePointCreateMock,
            findMany: restorePointFindManyMock,
            findUnique: restorePointFindUniqueMock,
            deleteMany: restorePointDeleteManyMock,
        },
        $transaction: transactionMock,
    },
}));

import {
    canDuplicate,
    createRestorePoint,
    getOrCreatePlan,
    getRestorePointById,
    getRestorePoints,
    lockFreeChannel,
    RESTORE_POINT_MAX_BYTES,
    setActivatedChannels,
    updatePlanBillingState,
} from '../lib/db';

// ── Fixtures ──────────────────────────────────────────────────────────────────

const STORE = 'abc123';

function makePlan(overrides: Record<string, unknown> = {}) {
    return {
        storeHash: STORE,
        tier: 'free',
        duplicateCount: 0,
        limit: 5,
        remaining: 5,
        channelCount: 1,
        lockedChannelId: null,
        activatedChannelIds: [],
        billingStatus: 'active',
        subscriptionId: null,
        cancelScheduledAt: null,
        currentPeriodEnd: null,
        ...overrides,
    };
}

function makeRestorePoint(overrides: Record<string, unknown> = {}) {
    return {
        id: 1,
        storeHash: STORE,
        channelId: 1,
        templateFile: 'pages/page',
        entityId: '42',
        pageLabel: null,
        widgetCount: 3,
        regionsJson: '[]',
        trigger: 'pre_duplicate',
        createdAt: new Date(),
        ...overrides,
    };
}

// ── RESTORE_POINT_MAX_BYTES ───────────────────────────────────────────────────

describe('RESTORE_POINT_MAX_BYTES', () => {
    it('is 500 000 bytes', () => {
        expect(RESTORE_POINT_MAX_BYTES).toBe(500_000);
    });
});

// ── getOrCreatePlan ───────────────────────────────────────────────────────────

describe('getOrCreatePlan', () => {
    afterEach(() => vi.resetAllMocks());

    it('upserts with the storeHash as the key and empty update', async () => {
        const plan = makePlan();
        planUpsertMock.mockResolvedValue(plan);

        const result = await getOrCreatePlan(STORE);

        expect(planUpsertMock).toHaveBeenCalledWith({
            where: { storeHash: STORE },
            create: { storeHash: STORE },
            update: {},
        });
        expect(result).toEqual(plan);
    });
});

// ── canDuplicate ──────────────────────────────────────────────────────────────

describe('canDuplicate', () => {
    afterEach(() => vi.resetAllMocks());

    it('allows a free plan with duplications remaining', async () => {
        planUpsertMock.mockResolvedValue(makePlan({ duplicateCount: 2 }));
        const result = await canDuplicate(STORE);
        expect(result).toEqual({ allowed: true, remaining: 3 });
    });

    it('blocks a free plan that has used all 5', async () => {
        planUpsertMock.mockResolvedValue(makePlan({ duplicateCount: 5 }));
        const result = await canDuplicate(STORE);
        expect(result).toEqual({ allowed: false, remaining: 0 });
    });

    it('reports remaining as 0 (not negative) when count exceeds limit', async () => {
        planUpsertMock.mockResolvedValue(makePlan({ duplicateCount: 7 }));
        const result = await canDuplicate(STORE);
        expect(result.remaining).toBe(0);
        expect(result.allowed).toBe(false);
    });

    it('allows unlimited duplications on a paid plan', async () => {
        planUpsertMock.mockResolvedValue(makePlan({ tier: 'pro', duplicateCount: 100 }));
        const result = await canDuplicate(STORE);
        expect(result).toEqual({ allowed: true, remaining: Infinity });
    });

    it('allows unlimited duplications on every paid tier', async () => {
        for (const tier of ['starter', 'pro', 'plus']) {
            planUpsertMock.mockResolvedValue(makePlan({ tier, duplicateCount: 999 }));
            const result = await canDuplicate(STORE);
            expect(result.allowed).toBe(true);
            expect(result.remaining).toBe(Infinity);
        }
    });
});

// ── lockFreeChannel ───────────────────────────────────────────────────────────

describe('lockFreeChannel', () => {
    afterEach(() => vi.resetAllMocks());

    it('calls updateMany with a conditional where clause that only targets unlocked free plans', async () => {
        planUpdateManyMock.mockResolvedValue({ count: 1 });
        await lockFreeChannel(STORE, 2);
        expect(planUpdateManyMock).toHaveBeenCalledWith({
            where: { storeHash: STORE, tier: 'free', lockedChannelId: null },
            data: { lockedChannelId: 2 },
        });
    });

    it('is a no-op when the channel is already locked (updateMany count = 0)', async () => {
        planUpdateManyMock.mockResolvedValue({ count: 0 });
        // Should not throw even if no rows are updated
        await expect(lockFreeChannel(STORE, 1)).resolves.toBeUndefined();
    });
});

// ── setActivatedChannels (normalizeChannelIds) ────────────────────────────────

describe('setActivatedChannels', () => {
    afterEach(() => vi.resetAllMocks());

    it('persists the provided channel ids', async () => {
        planUpdateMock.mockResolvedValue(makePlan({ activatedChannelIds: [1, 2] }));
        await setActivatedChannels(STORE, [1, 2]);
        expect(planUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
            data: { activatedChannelIds: [1, 2] },
        }));
    });

    it('deduplicates channel ids before saving', async () => {
        planUpdateMock.mockResolvedValue(makePlan());
        await setActivatedChannels(STORE, [3, 1, 3, 2]);
        const call = planUpdateMock.mock.calls[0][0];
        expect(call.data.activatedChannelIds).toEqual([1, 2, 3]);
    });

    it('sorts channel ids ascending before saving', async () => {
        planUpdateMock.mockResolvedValue(makePlan());
        await setActivatedChannels(STORE, [5, 2, 8]);
        const call = planUpdateMock.mock.calls[0][0];
        expect(call.data.activatedChannelIds).toEqual([2, 5, 8]);
    });

    it('strips non-positive integers and non-integer values', async () => {
        planUpdateMock.mockResolvedValue(makePlan());
        await setActivatedChannels(STORE, [0, -1, 1.5, 3]);
        const call = planUpdateMock.mock.calls[0][0];
        // 0 and -1 are not positive; 1.5 is not an integer — only 3 survives
        expect(call.data.activatedChannelIds).toEqual([3]);
    });

    it('saves an empty array when all ids are invalid', async () => {
        planUpdateMock.mockResolvedValue(makePlan());
        await setActivatedChannels(STORE, [0, -5]);
        const call = planUpdateMock.mock.calls[0][0];
        expect(call.data.activatedChannelIds).toEqual([]);
    });
});

// ── createRestorePoint ────────────────────────────────────────────────────────

describe('createRestorePoint', () => {
    beforeEach(() => vi.resetAllMocks());

    const baseData = {
        storeHash: STORE,
        channelId: 1,
        templateFile: 'pages/page',
        entityId: '42',
        widgetCount: 3,
        regionsJson: '[]',
        trigger: 'pre_duplicate' as const,
    };

    it('runs create and prune in a transaction', async () => {
        const point = makeRestorePoint();
        // Simulate transaction: the callback receives a tx object.
        transactionMock.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => {
            const tx = {
                restorePoint: {
                    create: vi.fn().mockResolvedValue(point),
                    findMany: vi.fn().mockResolvedValue([]),
                    deleteMany: vi.fn(),
                },
            };
            return cb(tx);
        });

        const result = await createRestorePoint(baseData);

        expect(transactionMock).toHaveBeenCalledOnce();
        expect(result).toEqual(point);
    });

    it('prunes oldest rows when count exceeds the retention limit', async () => {
        const point = makeRestorePoint();
        const oldIds = [{ id: 5 }, { id: 6 }]; // rows beyond the limit

        const txCreate = vi.fn().mockResolvedValue(point);
        const txFindMany = vi.fn().mockResolvedValue(oldIds);
        const txDeleteMany = vi.fn().mockResolvedValue({ count: 2 });

        transactionMock.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => {
            return cb({ restorePoint: { create: txCreate, findMany: txFindMany, deleteMany: txDeleteMany } });
        });

        await createRestorePoint(baseData);

        expect(txFindMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 10 }));
        expect(txDeleteMany).toHaveBeenCalledWith({ where: { id: { in: [5, 6] } } });
    });

    it('skips deleteMany when no rows are beyond the retention limit', async () => {
        const point = makeRestorePoint();
        const txCreate = vi.fn().mockResolvedValue(point);
        const txFindMany = vi.fn().mockResolvedValue([]); // nothing to prune
        const txDeleteMany = vi.fn();

        transactionMock.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => {
            return cb({ restorePoint: { create: txCreate, findMany: txFindMany, deleteMany: txDeleteMany } });
        });

        await createRestorePoint(baseData);

        expect(txDeleteMany).not.toHaveBeenCalled();
    });

    it('scopes the prune query to the same page key', async () => {
        const point = makeRestorePoint();
        const txCreate = vi.fn().mockResolvedValue(point);
        const txFindMany = vi.fn().mockResolvedValue([]);
        const txDeleteMany = vi.fn();

        transactionMock.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => {
            return cb({ restorePoint: { create: txCreate, findMany: txFindMany, deleteMany: txDeleteMany } });
        });

        await createRestorePoint(baseData);

        expect(txFindMany).toHaveBeenCalledWith(expect.objectContaining({
            where: {
                storeHash: STORE,
                channelId: 1,
                templateFile: 'pages/page',
                entityId: '42',
            },
        }));
    });
});

// ── getRestorePoints ──────────────────────────────────────────────────────────

describe('getRestorePoints', () => {
    afterEach(() => vi.resetAllMocks());

    it('queries by storeHash and channelId, newest first, omitting regionsJson', async () => {
        restorePointFindManyMock.mockResolvedValue([]);
        await getRestorePoints(STORE, 1);
        expect(restorePointFindManyMock).toHaveBeenCalledWith({
            where: { storeHash: STORE, channelId: 1 },
            orderBy: { createdAt: 'desc' },
            take: 50,
            omit: { regionsJson: true },
        });
    });

    it('respects a custom limit', async () => {
        restorePointFindManyMock.mockResolvedValue([]);
        await getRestorePoints(STORE, 1, 10);
        const call = restorePointFindManyMock.mock.calls[0][0];
        expect(call.take).toBe(10);
    });
});

// ── getRestorePointById ───────────────────────────────────────────────────────

describe('getRestorePointById', () => {
    afterEach(() => vi.resetAllMocks());

    it('fetches the full record including regionsJson', async () => {
        const point = makeRestorePoint();
        restorePointFindUniqueMock.mockResolvedValue(point);
        const result = await getRestorePointById(1);
        expect(restorePointFindUniqueMock).toHaveBeenCalledWith({ where: { id: 1 } });
        expect(result).toEqual(point);
    });

    it('returns null when the record does not exist', async () => {
        restorePointFindUniqueMock.mockResolvedValue(null);
        const result = await getRestorePointById(999);
        expect(result).toBeNull();
    });
});

// ── updatePlanBillingState ────────────────────────────────────────────────────

describe('updatePlanBillingState', () => {
    afterEach(() => vi.resetAllMocks());

    it('only sends fields that are explicitly provided (not undefined)', async () => {
        planUpdateMock.mockResolvedValue(makePlan({ tier: 'pro' }));
        await updatePlanBillingState(STORE, { tier: 'pro' });
        const call = planUpdateMock.mock.calls[0][0];
        expect(call.data).toEqual({ tier: 'pro' });
        expect(call.data).not.toHaveProperty('activatedChannelIds');
        expect(call.data).not.toHaveProperty('channelCount');
    });

    it('normalizes activatedChannelIds when provided', async () => {
        planUpdateMock.mockResolvedValue(makePlan());
        await updatePlanBillingState(STORE, { activatedChannelIds: [3, 1, 3] });
        const call = planUpdateMock.mock.calls[0][0];
        expect(call.data.activatedChannelIds).toEqual([1, 3]);
    });

    it('allows explicit null for nullable date fields', async () => {
        planUpdateMock.mockResolvedValue(makePlan());
        await updatePlanBillingState(STORE, { cancelScheduledAt: null, currentPeriodEnd: null });
        const call = planUpdateMock.mock.calls[0][0];
        expect(call.data.cancelScheduledAt).toBeNull();
        expect(call.data.currentPeriodEnd).toBeNull();
    });

    it('sends all provided fields in one update call', async () => {
        planUpdateMock.mockResolvedValue(makePlan());
        await updatePlanBillingState(STORE, {
            tier: 'starter',
            channelCount: 2,
            billingStatus: 'active',
            subscriptionId: 'sub_abc',
        });
        const call = planUpdateMock.mock.calls[0][0];
        expect(call.data).toMatchObject({
            tier: 'starter',
            channelCount: 2,
            billingStatus: 'active',
            subscriptionId: 'sub_abc',
        });
    });

    it('targets the correct store', async () => {
        planUpdateMock.mockResolvedValue(makePlan());
        await updatePlanBillingState(STORE, { tier: 'pro' });
        expect(planUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
            where: { storeHash: STORE },
        }));
    });
});
