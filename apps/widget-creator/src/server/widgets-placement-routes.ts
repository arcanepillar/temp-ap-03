/**
 * @module server/widgets-placement-routes
 *
 * CRUD routes for widget placement records. All routes enforce plan-level channel access
 * via `assertPlanCoversChannel` before touching BC APIs or placement data — a free-plan
 * store cannot access channels outside their locked channel.
 *
 * Route summary:
 * - GET    /api/placements              — list placements for a channel (or all channels)
 * - POST   /api/placements              — create a new placement
 * - PATCH  /api/placements/reorder      — reorder placements within a region (updates sortOrder)
 * - POST   /api/placements/:id/copy     — copy a placement to a different channel
 * - PATCH  /api/placements/:id          — update placement label/sortOrder/overrideJson
 * - DELETE /api/placements/:id          — remove a placement from BC and the DB
 */
import type { Hono } from 'hono';
import { createHttpError, errorResponse, jsonResponse } from './http';

const getSession = async (request: Request) => {
    const { getSessionFromRequest } = await import('@/lib/auth');
    return getSessionFromRequest(request);
};

const requireAccessToken = (accessToken: string | null | undefined) => {
    if (!accessToken) throw createHttpError(401, 'Missing access token.');
    return accessToken;
};

const getSearchParams = (request: Request) => new URL(request.url).searchParams;

/** Registers all widget placement CRUD routes on the Hono application instance. */
export function registerWidgetsPlacementRoutes(app: Hono) {
    app.get('/api/placements', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const searchParams = getSearchParams(context.req.raw);
            const channelIdParam = searchParams.get('channel_id');
            const pageTemplate = searchParams.get('page_template') ?? undefined;

            if (!channelIdParam) throw createHttpError(400, 'channel_id is required.');

            const { listAllPlacements, listPlacements } = await import('@/lib/services/placements');

            if (channelIdParam === 'all') {
                return jsonResponse(await listAllPlacements(session.storeHash));
            }

            const channelId = Number(channelIdParam);
            if (!channelId) throw createHttpError(400, 'channel_id must be a positive integer or "all".');

            const accessToken = requireAccessToken(session.accessToken);
            const { assertPlanCoversChannel } = await import('@/lib/services/channel-access');
            await assertPlanCoversChannel(accessToken, session.storeHash, channelId);

            return jsonResponse(await listPlacements(session.storeHash, channelId, pageTemplate));
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/placements', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);
            const body = await context.req.json() as {
                channelId?: number;
                entityId?: string | null;
                label?: string | null;
                merchantWidgetTemplateId?: number | null;
                overrideJson?: object | null;
                pageTemplate?: string;
                regionName?: string;
                sortOrder?: number;
            };
            const {
                channelId,
                pageTemplate,
                entityId,
                regionName,
                sortOrder,
                label,
                overrideJson,
                merchantWidgetTemplateId,
            } = body;

            if (!channelId || !pageTemplate || !regionName) {
                throw createHttpError(400, 'channelId, pageTemplate, and regionName are required.');
            }
            if (!merchantWidgetTemplateId) {
                throw createHttpError(400, 'merchantWidgetTemplateId is required.');
            }

            const { assertPlanCoversChannel } = await import('@/lib/services/channel-access');
            await assertPlanCoversChannel(accessToken, session.storeHash, channelId);

            const { createPlacement } = await import('@/lib/services/placements');
            const placement = await createPlacement(session.storeHash, accessToken, {
                channelId,
                entityId,
                label,
                merchantWidgetTemplateId,
                overrideJson,
                pageTemplate,
                regionName,
                sortOrder,
            });

            const { recordEvent } = await import('@/lib/events');
            recordEvent(session.storeHash, 'placement.saved', { channelId, pageTemplate });

            return jsonResponse(placement, 201);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.patch('/api/placements/reorder', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const { orderedIds } = await context.req.json() as { orderedIds?: unknown };

            if (!Array.isArray(orderedIds) || orderedIds.some((id) => typeof id !== 'number')) {
                throw createHttpError(400, 'orderedIds must be an array of numbers.');
            }

            const { reorderPlacements } = await import('@/lib/services/placements');
            await reorderPlacements(session.storeHash, orderedIds);

            return new Response(null, { status: 204 });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/placements/:id/copy', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);
            const placementId = Number(context.req.param('id'));
            if (!placementId) throw createHttpError(400, 'Invalid placement id.');

            const { targetChannelId } = await context.req.json() as { targetChannelId?: number };
            if (!targetChannelId) throw createHttpError(400, 'targetChannelId is required.');

            const { assertPlanCoversChannel } = await import('@/lib/services/channel-access');
            await assertPlanCoversChannel(accessToken, session.storeHash, targetChannelId);

            const { copyPlacementToChannel } = await import('@/lib/services/placements');
            const placement = await copyPlacementToChannel(
                session.storeHash,
                placementId,
                targetChannelId,
                accessToken,
            );

            return jsonResponse(placement, 201);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.patch('/api/placements/:id', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const placementId = Number(context.req.param('id'));
            if (!placementId) throw createHttpError(400, 'Invalid placement id.');

            const body = await context.req.json() as {
                label?: string | null;
                overrideJson?: object | null;
                sortOrder?: number;
            };
            const { updatePlacement } = await import('@/lib/services/placements');
            const placement = await updatePlacement(session.storeHash, placementId, body);

            return jsonResponse(placement);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.delete('/api/placements/:id', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);
            const placementId = Number(context.req.param('id'));
            if (!placementId) throw createHttpError(400, 'Invalid placement id.');

            const { deletePlacement } = await import('@/lib/services/placements');
            await deletePlacement(session.storeHash, placementId, accessToken);

            return new Response(null, { status: 204 });
        } catch (error) {
            return errorResponse(context, error);
        }
    });
}
