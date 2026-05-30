import type { Hono } from 'hono';
import { TEMPLATE_CONFIG, type DuplicateRequest, type Region } from '@/types';
import { createHttpError, errorResponse, jsonResponse, parsePositiveInteger } from './http';

interface ImportBody {
    channelId: number;
    templateFile: string;
    entityId?: string | null;
    regions: Region[];
}

const getSession = async (request: Request) => {
    const { getSessionFromRequest } = await import('@/lib/auth');
    return getSessionFromRequest(request);
};

type Session = Awaited<ReturnType<typeof getSession>>;

const requireAccessToken = (accessToken: string | null | undefined) => {
    if (!accessToken) throw createHttpError(401, 'Store has no access token.');
    return accessToken;
};

const getSearchParams = (request: Request) => new URL(request.url).searchParams;

export function registerDuplicatorWorkflowRoutes(app: Hono) {
    app.post('/api/bc/duplicate', async (context) => {
        let session: Session | null = null;
        let body: DuplicateRequest | null = null;

        try {
            session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);
            body = await context.req.json() as DuplicateRequest;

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

            if (!sourceTemplate) throw createHttpError(400, 'sourceTemplate is required.');
            if (mode !== 'full' && mode !== 'selective') {
                throw createHttpError(400, 'mode must be "full" or "selective".');
            }

            const {
                createRestorePoint,
                getOrCreatePlan,
                incrementDuplicateCount,
                lockFreeChannel,
                logDuplication,
                RESTORE_POINT_MAX_BYTES,
                setActivatedChannels,
            } = await import('@/lib/db');
            const { assertPlanCoversChannel } = await import('@/lib/services/channel-access');
            const {
                createPage,
                getPageSeoFields,
                getPageSnapshot,
                getPageUrl,
                patchPageSeoFields,
                publishPageWidgets,
                resolveEntityLabel,
            } = await import('@/lib/services/bigcommerce-content');
            const {
                buildSelectivePayload,
                countWidgets,
                filterGlobalRegions,
                mergeRegions,
                normalizeRegions,
                smartMergeRegions,
            } = await import('@/lib/services/duplication');
            const { recordEvent } = await import('@/lib/events');
            const plan = await getOrCreatePlan(session.storeHash);

            await assertPlanCoversChannel(accessToken, session.storeHash, channelId, plan);

            recordEvent(session.storeHash, 'duplication.started', { channelId, mode, sourceTemplate }, plan.tier);

            if (plan.tier === 'free' && plan.duplicateCount >= 5) {
                return jsonResponse({ error: 'Free plan limit reached', remaining: 0, upgradeRequired: true }, 403);
            }

            if (plan.tier === 'starter' && mode === 'selective') {
                return jsonResponse({ error: 'Individual widget selection requires the Pro plan.' }, 403);
            }

            if (!destEntityId && newPageData) {
                const newPage = await createPage(accessToken, session.storeHash, {
                    type: 'page',
                    name: newPageData.name,
                    url: newPageData.url,
                    is_visible: newPageData.is_visible,
                    channel_id: channelId,
                });
                destEntityId = String(newPage.id);
            }

            const destIsSingleton = TEMPLATE_CONFIG[destTemplate]?.entityType === null;
            if (!destEntityId && !newPageData && !destIsSingleton) {
                throw createHttpError(400, 'destEntityId or newPageData is required.');
            }

            const rawSnapshot = await getPageSnapshot(accessToken, session.storeHash, {
                channelId,
                templateFile: sourceTemplate,
                entityId: sourceEntityId ?? null,
            });
            const { regions: sourceRegions } = filterGlobalRegions(rawSnapshot);

            let destRegions: typeof sourceRegions;
            if (mode === 'full') {
                destRegions = sourceRegions;
            } else if (finalRegions && finalRegions.length > 0) {
                destRegions = normalizeRegions(finalRegions);
            } else {
                destRegions = buildSelectivePayload(sourceRegions, selectedWidgets ?? []);
            }

            if ((mergeStrategy === 'merge' || mergeStrategy === 'smart') && !finalRegions) {
                const existingSnapshot = await getPageSnapshot(accessToken, session.storeHash, {
                    channelId,
                    templateFile: destTemplate,
                    entityId: destEntityId,
                });
                const { regions: existingRegions } = filterGlobalRegions(existingSnapshot);
                destRegions = mergeStrategy === 'smart'
                    ? smartMergeRegions(existingRegions, destRegions)
                    : mergeRegions(existingRegions, destRegions);
            }

            if (!newPageData && destEntityId) {
                try {
                    const destSnapshot = await getPageSnapshot(accessToken, session.storeHash, {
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
                    // Restore point capture is best-effort and must not block a successful copy.
                }
            }

            await publishPageWidgets(accessToken, session.storeHash, {
                channelId,
                templateFile: destTemplate,
                entityId: destEntityId,
                regions: destRegions,
            });

            let seoFailed = false;
            if (copySeo && sourceEntityId && destEntityId && sourceTemplate === 'pages/page') {
                try {
                    const seoFields = await getPageSeoFields(
                        accessToken,
                        session.storeHash,
                        sourceEntityId,
                        channelId,
                    );
                    await patchPageSeoFields(
                        accessToken,
                        session.storeHash,
                        destEntityId,
                        channelId,
                        seoFields,
                    );
                } catch {
                    // Widget publish already succeeded — SEO is best-effort. Signal the
                    // client so it can warn the user rather than silently omitting fields.
                    seoFailed = true;
                }
            }

            const widgetsCopied = countWidgets(destRegions);

            // Resolve names in parallel — both are best-effort and never block the copy.
            const [sourceLabel, destLabel] = await Promise.all([
                resolveEntityLabel(accessToken, session.storeHash, sourceTemplate, sourceEntityId, channelId),
                resolveEntityLabel(accessToken, session.storeHash, destTemplate, destEntityId, channelId),
            ]);

            await logDuplication({
                storeHash: session.storeHash,
                channelId,
                sourceTemplate,
                sourceEntity: sourceEntityId ?? null,
                sourceLabel,
                destTemplate,
                destEntity: destEntityId,
                destLabel,
                widgetsCopied,
                mode,
                status: 'success',
            });

            if (plan.tier === 'free') {
                await lockFreeChannel(session.storeHash, channelId);
                await incrementDuplicateCount(session.storeHash);
            } else if (plan.activatedChannelIds.length === 0 && plan.channelCount === 1) {
                await setActivatedChannels(session.storeHash, [channelId]);
            }

            recordEvent(
                session.storeHash,
                'duplication.completed',
                { channelId, destTemplate, mode, sourceTemplate, widgetsCopied },
                plan.tier,
            );

            // Resolve the destination page URL so the client can build a Page Builder deep-link.
            // BC Page Builder uses `?redirectIframeUrl=/slug/` — it does not support `?pageId=N`.
            // Only meaningful for `pages/page` entities; singleton templates have no URL.
            let destPageUrl: string | null = null;
            if (destTemplate === 'pages/page' && destEntityId) {
                // For newly created pages the URL comes from the create response (already known).
                // For existing pages we fetch it; best-effort — a null just omits the toast link.
                destPageUrl = newPageData?.url ?? await getPageUrl(
                    accessToken,
                    session.storeHash,
                    destEntityId,
                    channelId,
                );
            }

            return jsonResponse({ success: true, destEntityId, seoFailed, destPageUrl });
        } catch (error) {
            if (session?.storeHash && body?.sourceTemplate) {
                const { logDuplication } = await import('@/lib/db');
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
                }).catch(() => undefined);

                const { recordEvent } = await import('@/lib/events');
                recordEvent(
                    session.storeHash,
                    'duplication.failed',
                    {
                        channelId: body.channelId ?? 1,
                        mode: (body.mode as 'full' | 'selective') ?? undefined,
                        reason: error instanceof Error ? error.message : undefined,
                        sourceTemplate: body.sourceTemplate,
                    },
                );
            }

            return errorResponse(context, error);
        }
    });

    app.get('/api/history', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const { getDuplicationHistory, getOrCreatePlan } = await import('@/lib/db');
            const { canPerformAction } = await import('@/lib/services/plan-enforcer');
            const plan = await getOrCreatePlan(session.storeHash);

            if (!canPerformAction(plan.tier, 'history')) {
                return jsonResponse({ error: 'Duplication history requires the Starter plan or above.' }, 403);
            }

            const searchParams = getSearchParams(context.req.raw);
            const limitParam = searchParams.get('limit');
            const limit = limitParam ? Math.min(parsePositiveInteger(limitParam, 'limit'), 200) : 50;
            const channelId = parsePositiveInteger(searchParams.get('channelId') ?? '1', 'channelId');

            // Optional filters: ?status=failed|success and ?days=7|30
            const statusParam = searchParams.get('status');
            const status = statusParam === 'success' || statusParam === 'failed' ? statusParam : undefined;
            const daysParam = searchParams.get('days');
            const days = daysParam ? Math.min(parsePositiveInteger(daysParam, 'days'), 365) : undefined;

            const history = await getDuplicationHistory(session.storeHash, channelId, limit, { status, days });

            return jsonResponse({ data: history });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.get('/api/restore', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);
            const { getOrCreatePlan, getRestorePoints } = await import('@/lib/db');
            const { assertPlanCoversChannel } = await import('@/lib/services/channel-access');
            const plan = await getOrCreatePlan(session.storeHash);

            if (plan.tier === 'free') {
                throw createHttpError(403, 'Restore points require the Starter plan or above.');
            }

            const channelId = parsePositiveInteger(
                getSearchParams(context.req.raw).get('channelId') ?? '1',
                'channelId',
            );

            await assertPlanCoversChannel(accessToken, session.storeHash, channelId, plan);
            const points = await getRestorePoints(session.storeHash, channelId);

            return jsonResponse({ data: points });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/restore/:id/apply', async (context) => {
        let session: Session | null = null;

        try {
            session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);
            const { getOrCreatePlan, getRestorePointById, logDuplication } = await import('@/lib/db');
            const { assertPlanCoversChannel } = await import('@/lib/services/channel-access');
            const { publishPageWidgets } = await import('@/lib/services/bigcommerce-content');
            const { countWidgets, normalizeRegions } = await import('@/lib/services/duplication');
            const plan = await getOrCreatePlan(session.storeHash);

            if (plan.tier === 'free') {
                throw createHttpError(403, 'Restore requires the Starter plan or above.');
            }

            const id = parsePositiveInteger(context.req.param('id'), 'restore point id');
            const point = await getRestorePointById(id);
            if (!point) throw createHttpError(404, 'Restore point not found.');

            if (point.storeHash !== session.storeHash) {
                throw createHttpError(403, 'Restore point does not belong to this store.');
            }

            await assertPlanCoversChannel(accessToken, session.storeHash, point.channelId, plan);
            const regions: Region[] = normalizeRegions(JSON.parse(point.regionsJson));

            await publishPageWidgets(accessToken, session.storeHash, {
                channelId: point.channelId,
                templateFile: point.templateFile,
                entityId: point.entityId ?? null,
                regions,
            });

            await logDuplication({
                storeHash: session.storeHash,
                channelId: point.channelId,
                sourceTemplate: point.templateFile,
                sourceEntity: point.entityId ?? null,
                // RestorePoint already stores the label captured at snapshot time.
                sourceLabel: point.pageLabel ?? null,
                destTemplate: point.templateFile,
                destEntity: point.entityId ?? null,
                destLabel: point.pageLabel ?? null,
                widgetsCopied: countWidgets(regions),
                mode: 'full',
                status: 'success',
            });

            return jsonResponse({ success: true });
        } catch (error) {
            if (session?.storeHash) {
                const { logDuplication } = await import('@/lib/db');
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
                }).catch(() => undefined);
            }

            return errorResponse(context, error);
        }
    });

    app.get('/api/layouts/export', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);
            const { getOrCreatePlan } = await import('@/lib/db');
            const { assertPlanCoversChannel } = await import('@/lib/services/channel-access');
            const { getPageSnapshot } = await import('@/lib/services/bigcommerce-content');
            const { filterGlobalRegions } = await import('@/lib/services/duplication');
            const plan = await getOrCreatePlan(session.storeHash);

            if (plan.tier !== 'pro' && plan.tier !== 'plus') {
                throw createHttpError(403, 'Layout export requires the Pro plan or above.');
            }

            const searchParams = getSearchParams(context.req.raw);
            const templateFile = searchParams.get('templateFile');
            const channelId = parsePositiveInteger(searchParams.get('channelId') ?? '1', 'channelId');
            const entityId = searchParams.get('entityId') ?? null;

            if (!templateFile) throw createHttpError(400, 'templateFile is required.');

            await assertPlanCoversChannel(accessToken, session.storeHash, channelId, plan);
            const snapshot = await getPageSnapshot(accessToken, session.storeHash, {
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
                // storeHash lets the import panel detect cross-store imports and trigger
                // widget UUID remapping — BC widget_template_uuids are store-scoped.
                storeHash: session.storeHash,
                regions,
            };
            const templateSlug = templateFile.replace(/\//g, '-');
            const dateSlug = new Date().toISOString().slice(0, 10);
            const entitySlug = entityId ? `-${entityId}` : '';
            const filename = `${templateSlug}${entitySlug}-${dateSlug}.json`;

            return new Response(JSON.stringify(payload, null, 2), {
                headers: {
                    'Content-Disposition': `attachment; filename="${filename}"`,
                    'Content-Type': 'application/json',
                },
                status: 200,
            });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/layouts/import', async (context) => {
        let session: Session | null = null;

        try {
            session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);
            const { getOrCreatePlan, logDuplication } = await import('@/lib/db');
            const { assertPlanCoversChannel } = await import('@/lib/services/channel-access');
            const { publishPageWidgets, resolveEntityLabel } = await import('@/lib/services/bigcommerce-content');
            const { countWidgets, normalizeRegions } = await import('@/lib/services/duplication');
            const plan = await getOrCreatePlan(session.storeHash);

            if (plan.tier !== 'pro' && plan.tier !== 'plus') {
                throw createHttpError(403, 'Layout import requires the Pro plan or above.');
            }

            const body = await context.req.json() as ImportBody;
            const { channelId, templateFile, entityId, regions } = body;
            const parsedChannelId = parsePositiveInteger(channelId, 'channelId');

            if (!templateFile) throw createHttpError(400, 'templateFile is required.');
            if (!Array.isArray(regions)) {
                throw createHttpError(400, 'regions must be an array.');
            }
            // Empty regions is valid — means "clear all widgets from this page."

            // Cross-type imports (e.g. pages/home → pages/product) are permitted — the
            // client's region reconciliation step ensures only region names valid for the
            // destination template are included in the payload before it reaches here.

            await assertPlanCoversChannel(accessToken, session.storeHash, parsedChannelId, plan);
            const normalized = normalizeRegions(regions);

            await publishPageWidgets(accessToken, session.storeHash, {
                channelId: parsedChannelId,
                templateFile,
                entityId: entityId ?? null,
                regions: normalized,
            });

            const destLabel = await resolveEntityLabel(
                accessToken, session.storeHash, templateFile, entityId, parsedChannelId,
            );

            await logDuplication({
                storeHash: session.storeHash,
                channelId: parsedChannelId,
                sourceTemplate: 'import',
                sourceEntity: null,
                sourceLabel: null,
                destTemplate: templateFile,
                destEntity: entityId ?? null,
                destLabel,
                widgetsCopied: countWidgets(normalized),
                mode: 'full',
                status: 'success',
            });

            return jsonResponse({ success: true });
        } catch (error) {
            if (session?.storeHash) {
                const { logDuplication } = await import('@/lib/db');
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
                }).catch(() => undefined);
            }

            return errorResponse(context, error);
        }
    });
}
