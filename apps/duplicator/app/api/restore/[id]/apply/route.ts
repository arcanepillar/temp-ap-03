import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse, createHttpError, parsePositiveInteger } from '@/lib/http';
import { getOrCreatePlan, getRestorePointById, logDuplication } from '@/lib/db';
import { assertPlanCoversChannel } from '@/lib/services/channel-access';
import { publishPageWidgets } from '@/lib/services/bigcommerce-content';
import { normalizeRegions, countWidgets } from '@/lib/services/duplication';
import type { Region } from '@/types';

/**
 * Publishes a previously captured restore point back to the original page.
 * Ownership is verified against the session store hash before any write occurs.
 */
export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const session = await getSession(request);

    try {
        if (!session.accessToken) throw createHttpError(401, 'Store has no access token.');

        const plan = await getOrCreatePlan(session.storeHash);
        if (plan.tier === 'free') {
            throw createHttpError(403, 'Restore requires the Starter plan or above.');
        }

        const { id: rawId } = await params;
        const id = parsePositiveInteger(rawId, 'restore point id');

        const point = await getRestorePointById(id);
        if (!point) throw createHttpError(404, 'Restore point not found.');

        // Ownership check: a store can only restore its own snapshots.
        if (point.storeHash !== session.storeHash) {
            throw createHttpError(403, 'Restore point does not belong to this store.');
        }

        await assertPlanCoversChannel(session.accessToken, session.storeHash, point.channelId, plan);
        const regions: Region[] = normalizeRegions(JSON.parse(point.regionsJson));

        await publishPageWidgets(session.accessToken, session.storeHash, {
            channelId: point.channelId,
            templateFile: point.templateFile,
            entityId: point.entityId ?? null,
            regions,
        });

        // Log the restore as a duplication event so it appears in history.
        await logDuplication({
            storeHash: session.storeHash,
            channelId: point.channelId,
            sourceTemplate: point.templateFile,
            sourceEntity: point.entityId ?? null,
            destTemplate: point.templateFile,
            destEntity: point.entityId ?? null,
            widgetsCopied: countWidgets(regions),
            mode: 'full',
            status: 'success',
        });

        return NextResponse.json({ success: true });
    } catch (error) {
        // Best-effort failure log mirrors the duplicate route pattern.
        if (session?.storeHash) {
            await logDuplication({
                storeHash: session.storeHash,
                channelId: 1,
                sourceTemplate: 'restore',
                sourceEntity: null,
                destTemplate: 'restore',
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
