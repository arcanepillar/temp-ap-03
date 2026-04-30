import type { Plan } from '@/lib/generated/prisma/client';
import { getOrCreatePlan } from '@/lib/db';
import { createHttpError } from '@/lib/http';
import { listChannels } from './bigcommerce-content';

const getFallbackCoveredChannelIds = async (
    accessToken: string,
    storeHash: string,
    channelCount: number,
) => {
    const channels = await listChannels(accessToken, storeHash);
    return channels.slice(0, Math.max(1, channelCount)).map((channel) => channel.id);
};

/**
 * Server-side channel enforcement mirrors the client selector: explicit activated
 * channels win; otherwise paid plans fall back to the first `channelCount` store
 * channels until the merchant saves a specific allowlist.
 */
export async function assertPlanCoversChannel(
    accessToken: string,
    storeHash: string,
    channelId: number,
    existingPlan?: Plan,
): Promise<Plan> {
    const plan = existingPlan ?? await getOrCreatePlan(storeHash);

    if (plan.tier === 'free') {
        if (plan.lockedChannelId !== null && plan.lockedChannelId !== channelId) {
            throw createHttpError(
                403,
                'Free plan is locked to the channel used on your first duplication. Upgrade to use additional channels.',
            );
        }

        return plan;
    }

    const coveredChannelIds =
        plan.activatedChannelIds.length > 0
            ? plan.activatedChannelIds
            : await getFallbackCoveredChannelIds(accessToken, storeHash, plan.channelCount);

    if (!coveredChannelIds.includes(channelId)) {
        throw createHttpError(
            403,
            'This channel is not covered by your current plan. Update Billing to change channel coverage.',
        );
    }

    return plan;
}
