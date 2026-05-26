import { afterEach, describe, expect, it, vi } from 'vitest';

const {
    planUpsertMock,
    planUpdateMock,
    planUpdateManyMock,
} = vi.hoisted(() => ({
    planUpsertMock: vi.fn(),
    planUpdateMock: vi.fn(),
    planUpdateManyMock: vi.fn(),
}));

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
    },
}));

import {
    getOrCreatePlan,
    lockFreeChannel,
    setActivatedChannels,
    updatePlanBillingState,
} from '../lib/db';

const STORE = 'abc123';

function makePlan(overrides: Record<string, unknown> = {}) {
    return {
        storeHash: STORE,
        tier: 'free',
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
        await expect(lockFreeChannel(STORE, 1)).resolves.toBeUndefined();
    });
});

// ── setActivatedChannels ──────────────────────────────────────────────────────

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
        expect(call.data.activatedChannelIds).toEqual([3]);
    });

    it('saves an empty array when all ids are invalid', async () => {
        planUpdateMock.mockResolvedValue(makePlan());
        await setActivatedChannels(STORE, [0, -5]);
        const call = planUpdateMock.mock.calls[0][0];
        expect(call.data.activatedChannelIds).toEqual([]);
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
