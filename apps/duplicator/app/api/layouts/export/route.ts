import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse, createHttpError, parsePositiveInteger } from '@/lib/http';
import { assertPlanCoversChannel } from '@/lib/services/channel-access';
import { getPageSnapshot } from '@/lib/services/bigcommerce-content';
import { filterGlobalRegions } from '@/lib/services/duplication';
import { getOrCreatePlan } from '@/lib/db';

/**
 * Exports the current widget layout for a page as a self-describing JSON file.
 * The response carries a Content-Disposition header so the browser treats it as
 * a download. Including metadata (templateFile, entityId, exportedAt) in the
 * payload lets the import UI auto-populate its selectors when the file is loaded.
 */
export async function GET(request: NextRequest) {
    try {
        const session = await getSession(request);
        if (!session.accessToken) throw createHttpError(401, 'Store has no access token.');

        const plan = await getOrCreatePlan(session.storeHash);
        if (plan.tier !== 'pro' && plan.tier !== 'plus') {
            throw createHttpError(403, 'Layout export requires the Pro plan or above.');
        }

        const sp = request.nextUrl.searchParams;
        const templateFile = sp.get('templateFile');
        const channelId    = parsePositiveInteger(sp.get('channelId') ?? '1', 'channelId');
        const entityId     = sp.get('entityId') ?? null;

        if (!templateFile)               throw createHttpError(400, 'templateFile is required.');

        await assertPlanCoversChannel(session.accessToken, session.storeHash, channelId, plan);
        const snapshot = await getPageSnapshot(session.accessToken, session.storeHash, {
            channelId,
            templateFile,
            entityId,
        });

        const { regions } = filterGlobalRegions(snapshot);

        const payload = {
            exportedAt: new Date().toISOString(),
            templateFile,
            entityId: entityId ?? null,
            channelId,
            regions,
        };

        // Build a readable filename: e.g. pages-page-123-2026-04-17.json
        const templateSlug = templateFile.replace(/\//g, '-');
        const dateSlug = new Date().toISOString().slice(0, 10);
        const entitySlug = entityId ? `-${entityId}` : '';
        const filename = `${templateSlug}${entitySlug}-${dateSlug}.json`;

        return new NextResponse(JSON.stringify(payload, null, 2), {
            status: 200,
            headers: {
                'Content-Type': 'application/json',
                'Content-Disposition': `attachment; filename="${filename}"`,
            },
        });
    } catch (error) {
        return errorResponse(error);
    }
}
