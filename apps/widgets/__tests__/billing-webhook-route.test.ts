import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { getBCVerifyMock, syncPlanFromWebhookPayloadMock } = vi.hoisted(() => ({
    getBCVerifyMock: vi.fn(),
    syncPlanFromWebhookPayloadMock: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
    getBCVerify: getBCVerifyMock,
}));

vi.mock('@/lib/services/billing/reconcile', () => ({
    syncPlanFromWebhookPayload: syncPlanFromWebhookPayloadMock,
}));

import { POST } from '@/app/api/billing/webhook/route';

const makeRequest = (body: unknown) =>
    new Request('http://localhost/api/billing/webhook', {
        body: JSON.stringify(body),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
    });

describe('billing webhook route', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.stubEnv('BC_PLAN_ID_PRO', 'pro-plan-123');
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
    });

    it('normalizes webhook payloads before syncing plan state', async () => {
        getBCVerifyMock.mockReturnValue({
            store_hash: 'abc123',
            data: {
                subscription: {
                    channel_count: 2,
                    current_period_end: '2026-05-16T00:00:00.000Z',
                    id: 'sub-1',
                    plan_id: 'pro-plan-123',
                    status: 'PAST_DUE',
                    trial_ends_at: '2026-04-20T00:00:00.000Z',
                },
            },
        });
        syncPlanFromWebhookPayloadMock.mockResolvedValue({ storeHash: 'abc123' });

        const response = await POST(makeRequest({ signed_payload_jwt: 'signed-jwt' }) as never);

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({ received: true });
        expect(getBCVerifyMock).toHaveBeenCalledWith({ signed_payload_jwt: 'signed-jwt' });
        expect(syncPlanFromWebhookPayloadMock).toHaveBeenCalledWith('abc123', {
            billingStatus: 'past_due',
            channelCount: 2,
            currentPeriodEnd: new Date('2026-05-16T00:00:00.000Z'),
            subscriptionId: 'sub-1',
            tier: 'pro',
            trialEndsAt: new Date('2026-04-20T00:00:00.000Z'),
        });
    });

    it('returns 400 when the signed payload is missing', async () => {
        const response = await POST(makeRequest({}) as never);

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toEqual({
            message: 'signed_payload_jwt is required.',
        });
        expect(getBCVerifyMock).not.toHaveBeenCalled();
        expect(syncPlanFromWebhookPayloadMock).not.toHaveBeenCalled();
    });
});
