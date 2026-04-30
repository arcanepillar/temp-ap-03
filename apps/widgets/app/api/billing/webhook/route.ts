import { type NextRequest, NextResponse } from 'next/server';
import { getBCVerify } from '@/lib/auth';
import { errorResponse, createHttpError } from '@/lib/http';
import { syncPlanFromWebhookPayload } from '@/lib/services/billing/reconcile';
import { mapPlanIdToTier } from '@/lib/services/plan-enforcer';
import type { BillingStatus } from '@/types';

interface BillingPayload {
    store_hash?: string;
    data?: {
        subscription?: {
            current_period_end?: string | null;
            id?: string;
            plan_id?: string;
            status?: string;
            channel_count?: number;
            trial_ends_at?: string | null;
        };
    };
}

const normalizeBillingStatus = (status?: string): BillingStatus => {
    switch ((status ?? 'active').toLowerCase()) {
        case 'cancelled':
            return 'cancelled';
        case 'past_due':
            return 'past_due';
        case 'trialing':
            return 'trialing';
        case 'suspended':
            return 'suspended';
        case 'active':
        default:
            return 'active';
    }
};

const parseDate = (value?: string | null) => (value ? new Date(value) : null);

/**
 * BigCommerce unified billing webhook. The payload is signed with the same mechanism
 * as app-load, so this route reuses `getBCVerify()` and then syncs plan state
 * through the shared billing reconciliation path.
 */
export async function POST(request: NextRequest) {
    try {
        const body = await request.json() as { signed_payload_jwt?: string };
        if (!body.signed_payload_jwt) throw createHttpError(400, 'signed_payload_jwt is required.');

        const payload = getBCVerify({ signed_payload_jwt: body.signed_payload_jwt }) as BillingPayload;

        const storeHash = payload.store_hash;
        const subscription = payload.data?.subscription;

        if (!storeHash) throw createHttpError(400, 'Invalid webhook payload: missing store_hash.');

        await syncPlanFromWebhookPayload(storeHash, {
            billingStatus: normalizeBillingStatus(subscription?.status),
            channelCount: subscription?.channel_count ?? 1,
            currentPeriodEnd: parseDate(subscription?.current_period_end),
            subscriptionId: subscription?.id ?? null,
            tier: mapPlanIdToTier(subscription?.plan_id ?? ''),
            trialEndsAt: parseDate(subscription?.trial_ends_at),
        });

        return NextResponse.json({ received: true });
    } catch (error) {
        return errorResponse(error);
    }
}
