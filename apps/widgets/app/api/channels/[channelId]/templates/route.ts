import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse } from '@/lib/http';
import { getOrCreatePlan } from '@/lib/db';
import { listTemplatesForChannel } from '@/lib/services/channel-templates';

type Params = { params: Promise<{ channelId: string }> };

export async function GET(request: NextRequest, { params }: Params) {
    try {
        const session = await getSession(request);
        const { channelId } = await params;
        const plan = await getOrCreatePlan(session.storeHash);
        const templates = await listTemplatesForChannel(session.storeHash, Number(channelId), plan.tier);
        return NextResponse.json(templates);
    } catch (error) {
        return errorResponse(error);
    }
}
