import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse, createHttpError, parsePositiveInteger } from '@/lib/http';
import { assertPlanCoversChannel } from '@/lib/services/channel-access';
import { publishPageWidgets } from '@/lib/services/bigcommerce-content';
import { normalizeRegions, countWidgets } from '@/lib/services/duplication';
import { getOrCreatePlan, logDuplication } from '@/lib/db';
import type { Region } from '@/types';

interface ImportBody {
    channelId: number;
    templateFile: string;
    entityId?: string | null;
    regions: Region[];
}

/**
 * Publishes an uploaded layout JSON to the specified destination page.
 * Regions are normalized server-side before the write so a tampered or
 * schema-mismatched file cannot corrupt the page builder state.
 */
export async function POST(request: NextRequest) {
    let session: Awaited<ReturnType<typeof getSession>> | null = null;

    try {
        session = await getSession(request);
        if (!session.accessToken) throw createHttpError(401, 'Store has no access token.');

        const plan = await getOrCreatePlan(session.storeHash);
        if (plan.tier !== 'pro' && plan.tier !== 'plus') {
            throw createHttpError(403, 'Layout import requires the Pro plan or above.');
        }

        const body = await request.json() as ImportBody;
        const { channelId, templateFile, entityId, regions } = body;
        const parsedChannelId = parsePositiveInteger(channelId, 'channelId');

        if (!templateFile)                          throw createHttpError(400, 'templateFile is required.');
        if (!Array.isArray(regions) || regions.length === 0) throw createHttpError(400, 'regions must be a non-empty array.');

        await assertPlanCoversChannel(session.accessToken, session.storeHash, parsedChannelId, plan);
        const normalized = normalizeRegions(regions);

        await publishPageWidgets(session.accessToken, session.storeHash, {
            channelId: parsedChannelId,
            templateFile,
            entityId: entityId ?? null,
            regions: normalized,
        });

        await logDuplication({
            storeHash: session.storeHash,
            channelId: parsedChannelId,
            sourceTemplate: 'import',
            sourceEntity: null,
            destTemplate: templateFile,
            destEntity: entityId ?? null,
            widgetsCopied: countWidgets(normalized),
            mode: 'full',
            status: 'success',
        });

        return NextResponse.json({ success: true });
    } catch (error) {
        if (session?.storeHash) {
            await logDuplication({
                storeHash: session.storeHash,
                channelId: 1,
                sourceTemplate: 'import',
                sourceEntity: null,
                destTemplate: 'import',
                destEntity: null,
                widgetsCopied: 0,
                mode: 'full',
                status: 'failed',
                errorMessage: error instanceof Error ? error.message : String(error),
            }).catch(() => {});
        }
        return errorResponse(error);
    }
}
