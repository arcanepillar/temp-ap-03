import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse, createHttpError } from '@/lib/http';
import { getOrCreatePlan, setActivatedChannels } from '@/lib/db';

/**
 * PATCH /api/bc/channels/activate
 *
 * Saves the merchant's explicit channel allowlist for their paid plan.
 * The selection must not exceed the plan's channelCount entitlement.
 * Free plans cannot use this endpoint — they are governed by lockedChannelId.
 */
export async function PATCH(request: NextRequest) {
    try {
        const session = await getSession(request);
        const body = await request.json() as { channelIds?: unknown };

        if (!Array.isArray(body.channelIds)) {
            throw createHttpError(400, 'channelIds must be an array.');
        }

        const channelIds = body.channelIds as number[];

        if (channelIds.some((id) => typeof id !== 'number' || !Number.isInteger(id) || id < 1)) {
            throw createHttpError(400, 'channelIds must be an array of positive integers.');
        }

        const plan = await getOrCreatePlan(session.storeHash);

        if (plan.tier === 'free') {
            throw createHttpError(403, 'Free plans cannot configure a channel allowlist.');
        }

        if (channelIds.length > plan.channelCount) {
            throw createHttpError(
                403,
                `Your plan allows ${plan.channelCount} channel${plan.channelCount !== 1 ? 's' : ''}. You selected ${channelIds.length}.`,
            );
        }

        // Swapping which channels fill a slot is not permitted — it would let merchants
        // rotate access across channels without paying for additional slots. New channels
        // can only be added through a billing checkout.
        if (plan.activatedChannelIds.length > 0) {
            const existingSet = new Set(plan.activatedChannelIds);
            const addedChannels = channelIds.filter((id) => !existingSet.has(id));
            if (addedChannels.length > 0) {
                throw createHttpError(
                    403,
                    'Adding new channels requires a billing checkout. You can only remove channels from your current selection here.',
                );
            }
        }

        const updated = await setActivatedChannels(session.storeHash, channelIds);

        return NextResponse.json({ activatedChannelIds: updated.activatedChannelIds });
    } catch (error) {
        return errorResponse(error);
    }
}
