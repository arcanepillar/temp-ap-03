import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse, createHttpError, parsePositiveInteger } from '@/lib/http';
import {
    getPageSnapshot,
    publishPageWidgets,
    createPage,
    getPageSeoFields,
    patchPageSeoFields,
} from '@/lib/services/bigcommerce-content';
import {
    filterGlobalRegions,
    buildSelectivePayload,
    mergeRegions,
    smartMergeRegions,
    normalizeRegions,
    countWidgets,
} from '@/lib/services/duplication';
import {
    canDuplicate,
    createRestorePoint,
    getOrCreatePlan,
    incrementDuplicateCount,
    lockFreeChannel,
    logDuplication,
    RESTORE_POINT_MAX_BYTES,
    setActivatedChannels,
} from '@/lib/db';
import { assertPlanCoversChannel } from '@/lib/services/channel-access';
import { TEMPLATE_CONFIG } from '@/types';
import type { DuplicateRequest } from '@/types';

type Session = Awaited<ReturnType<typeof getSession>>;

/**
 * Executes the page duplication workflow end to end: entitlement checks, optional
 * destination-page creation, snapshot reads, publish, and best-effort audit logging.
 */
export async function POST(request: NextRequest) {
    // Hoisted so the catch block can reference them for failure logging.
    let session: Session | null = null;
    let body: DuplicateRequest | null = null;

    try {
        session = await getSession(request);
        if (!session.accessToken) throw createHttpError(401, 'Store has no access token.');

        body = await request.json() as DuplicateRequest & { destChannelId?: number | null };
        const {
            sourceTemplate,
            sourceEntityId,
            newPageData,
            mode,
            selectedWidgets,
            finalRegions,
            mergeStrategy,
            copySeo,
        } = body;
        const channelId = parsePositiveInteger(body.channelId, 'channelId');
        const destTemplate = body.destTemplate ?? sourceTemplate;
        let { destEntityId } = body;

        if (
            body.destChannelId !== undefined &&
            body.destChannelId !== null &&
            body.destChannelId !== channelId
        ) {
            throw createHttpError(400, 'Cross-channel duplication is currently disabled.');
        }

        if (!sourceTemplate)         throw createHttpError(400, 'sourceTemplate is required.');
        if (mode !== 'full' && mode !== 'selective') {
            throw createHttpError(400, 'mode must be "full" or "selective".');
        }

        // Plan enforcement stays server-side even though the UI hides unavailable actions.
        const plan = await getOrCreatePlan(session.storeHash);
        await assertPlanCoversChannel(session.accessToken, session.storeHash, channelId, plan);

        if (plan.tier === 'free' && plan.duplicateCount >= 5) {
            return NextResponse.json(
                { error: 'Free plan limit reached', remaining: 0, upgradeRequired: true },
                { status: 403 },
            );
        }

        if (plan.tier === 'starter' && mode === 'selective') {
            return NextResponse.json(
                { error: 'Individual widget selection requires the Pro plan.' },
                { status: 403 },
            );
        }

        // Create the destination page first so every later read/write path has a concrete entity id.
        if (!destEntityId && newPageData) {
            const newPage = await createPage(session.accessToken, session.storeHash, {
                type: 'page',
                name: newPageData.name,
                url: newPageData.url,
                is_visible: newPageData.is_visible,
                channel_id: channelId,
            });
            destEntityId = String(newPage.id);
        }

        // Singleton templates (e.g. home, contact-us) are addressed by template alone — entityId
        // is legitimately null. Any other destination requires either an entity id or new page data.
        const destIsSingleton = TEMPLATE_CONFIG[destTemplate]?.entityType === null;
        if (!destEntityId && !newPageData && !destIsSingleton) {
            throw createHttpError(400, 'destEntityId or newPageData is required.');
        }

        // Source snapshots are normalized and stripped of global regions before any merge logic.
        const rawSnapshot = await getPageSnapshot(session.accessToken, session.storeHash, {
            channelId,
            templateFile: sourceTemplate,
            entityId: sourceEntityId ?? null,
        });
        const { regions: sourceRegions } = filterGlobalRegions(rawSnapshot);

        // New selective flow: client sends the full ordered draft via `finalRegions`.
        // Legacy selective flow: derive from per-item selections.
        // Full-copy flow: use source regions as-is.
        let destRegions: typeof sourceRegions;
        if (mode === 'full') {
            destRegions = sourceRegions;
        } else if (finalRegions && finalRegions.length > 0) {
            // Normalize again server-side so any missing `type` fields from BC snapshots
            // cannot leak back into the publish payload.
            destRegions = normalizeRegions(finalRegions);
        } else {
            destRegions = buildSelectivePayload(sourceRegions, selectedWidgets ?? []);
        }

        // Merge strategies only apply when the client has not already built the final ordered draft.
        if ((mergeStrategy === 'merge' || mergeStrategy === 'smart') && !finalRegions) {
            const existingSnapshot = await getPageSnapshot(session.accessToken, session.storeHash, {
                channelId,
                templateFile: destTemplate,
                entityId: destEntityId,
            });
            const { regions: existingRegions } = filterGlobalRegions(existingSnapshot);
            destRegions = mergeStrategy === 'smart'
                ? smartMergeRegions(existingRegions, destRegions)
                : mergeRegions(existingRegions, destRegions);
        }

        // Capture the destination's current state before overwriting it so the
        // merchant can roll back. Only applies to existing pages (new pages have
        // nothing to restore). Best-effort: a snapshot failure must not block the copy.
        if (!newPageData && destEntityId) {
            try {
                const destSnapshot = await getPageSnapshot(session.accessToken, session.storeHash, {
                    channelId,
                    templateFile: destTemplate,
                    entityId: destEntityId,
                });
                const { regions: destRegionsBeforeCopy } = filterGlobalRegions(destSnapshot);
                const json = JSON.stringify(destRegionsBeforeCopy);

                if (json.length <= RESTORE_POINT_MAX_BYTES) {
                    await createRestorePoint({
                        storeHash: session.storeHash,
                        channelId,
                        templateFile: destTemplate,
                        entityId: destEntityId,
                        widgetCount: countWidgets(destRegionsBeforeCopy),
                        regionsJson: json,
                        trigger: 'pre_duplicate',
                    });
                }
            } catch {
                // Never let snapshot failures surface to the merchant as a copy error.
            }
        }

        // Publish happens only once the full destination payload is assembled.
        await publishPageWidgets(session.accessToken, session.storeHash, {
            channelId,
            templateFile: destTemplate,
            entityId: destEntityId,
            regions: destRegions,
        });

        // SEO copy is best-effort: a failure must never roll back a successful widget publish.
        // Only applicable to `pages/page` where entityId is a numeric Content Pages id.
        if (copySeo && sourceEntityId && destEntityId && sourceTemplate === 'pages/page') {
            try {
                const seoFields = await getPageSeoFields(
                    session.accessToken, session.storeHash, sourceEntityId, channelId,
                );
                await patchPageSeoFields(
                    session.accessToken, session.storeHash, destEntityId, channelId, seoFields,
                );
            } catch {
                // Swallow — widget publish already succeeded.
            }
        }

        // Free-plan counters advance only after a successful publish. Failed attempts are logged separately.
        const widgetsCopied = countWidgets(destRegions);
        await logDuplication({
            storeHash: session.storeHash,
            channelId,
            sourceTemplate,
            sourceEntity: sourceEntityId ?? null,
            destTemplate,
            destEntity: destEntityId,
            widgetsCopied,
            mode,
            status: 'success',
        });

        if (plan.tier === 'free') {
            // Lock the channel on first use and increment the duplication counter.
            await lockFreeChannel(session.storeHash, channelId);
            await incrementDuplicateCount(session.storeHash);
        } else if (plan.activatedChannelIds.length === 0 && plan.channelCount === 1) {
            // Persist the first covered channel for 1-slot paid plans so later server-side
            // checks do not depend on the fallback "first channel" heuristic.
            await setActivatedChannels(session.storeHash, [channelId]);
        }

        return NextResponse.json({ success: true, destEntityId });
    } catch (error) {
        // Best-effort failure log: never let telemetry errors hide the real API failure.
        if (session?.storeHash && body?.sourceTemplate) {
            await logDuplication({
                storeHash: session.storeHash,
                channelId: body.channelId ?? 1,
                sourceTemplate: body.sourceTemplate,
                sourceEntity: body.sourceEntityId ?? null,
                destTemplate: body.destTemplate ?? body.sourceTemplate,
                destEntity: body.destEntityId ?? null,
                widgetsCopied: 0,
                mode: body.mode ?? 'full',
                status: 'failed',
                errorMessage: error instanceof Error ? error.message : String(error),
            }).catch(() => { /* swallow — don't mask the original error */ });
        }

        return errorResponse(error);
    }
}

// Keep `canDuplicate` available as a named export for tests.
export { canDuplicate };
