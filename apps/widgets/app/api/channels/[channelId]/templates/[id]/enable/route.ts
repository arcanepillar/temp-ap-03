import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse, createHttpError } from '@/lib/http';
import { getOrCreatePlan } from '@/lib/db';
import { enableTemplate } from '@/lib/services/channel-templates';
import { getPlanFeatures } from '@/lib/services/plan-enforcer';
import prisma from '@/lib/prisma';

const TIER_RANK: Record<string, number> = { free: 0, starter: 1, pro: 2, plus: 3 };

type Params = { params: Promise<{ channelId: string; id: string }> };

export async function POST(request: NextRequest, { params }: Params) {
    try {
        const session = await getSession(request);
        if (!session.accessToken) throw createHttpError(401, 'Store has no access token.');

        const { channelId, id } = await params;
        const plan = await getOrCreatePlan(session.storeHash);

        // Enforce channel coverage — free plans are limited to one channel.
        const features = getPlanFeatures(plan.tier);
        if (features.maxChannels === 1 && plan.lockedChannelId !== null && plan.lockedChannelId !== Number(channelId)) {
            throw createHttpError(403, 'Free plan is locked to one channel. Upgrade to use additional channels.');
        }

        // Enforce tier gate — merchant cannot enable a template above their plan.
        const template = await prisma.widgetTemplate.findUnique({ where: { id: Number(id) }, select: { minTier: true } });
        if (!template) throw createHttpError(404, 'Widget template not found.');
        if ((TIER_RANK[template.minTier] ?? 0) > (TIER_RANK[plan.tier] ?? 0)) {
            throw createHttpError(403, `This template requires a higher plan tier.`);
        }

        const channelTemplate = await enableTemplate(
            session.storeHash,
            Number(channelId),
            Number(id),
            session.accessToken,
        );

        return NextResponse.json(channelTemplate);
    } catch (error) {
        return errorResponse(error);
    }
}
