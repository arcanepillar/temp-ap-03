import type { Hono } from 'hono';
import { createHttpError, errorResponse, jsonResponse, parsePositiveInteger } from './http';

const getSession = async (request: Request) => {
    const { getSessionFromRequest } = await import('@/lib/auth');
    return getSessionFromRequest(request);
};

const requireAccessToken = (accessToken: string | null | undefined, message = 'Store has no access token.') => {
    if (!accessToken) throw createHttpError(401, message);
    return accessToken;
};

const getSearchParams = (request: Request) => new URL(request.url).searchParams;

const readJson = async (request: { json: () => Promise<unknown> }) =>
    request.json().catch(() => ({}));


export function registerWidgetsTemplateRoutes(app: Hono) {
    app.get('/api/widget-templates', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const channelIdParam = getSearchParams(context.req.raw).get('channel_id');
            const channelId = channelIdParam
                ? parsePositiveInteger(channelIdParam, 'channel_id')
                : 1;
            const { getOrCreatePlan } = await import('@/lib/db');
            const { listTemplatesForChannel } = await import('@/lib/services/channel-templates');
            const plan = await getOrCreatePlan(session.storeHash);
            const templates = await listTemplatesForChannel(session.storeHash, channelId, plan.tier);

            return jsonResponse(templates);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.get('/api/channels/:channelId/templates', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const channelId = Number(context.req.param('channelId'));
            const { getOrCreatePlan } = await import('@/lib/db');
            const { listTemplatesForChannel } = await import('@/lib/services/channel-templates');
            const plan = await getOrCreatePlan(session.storeHash);
            const templates = await listTemplatesForChannel(session.storeHash, channelId, plan.tier);

            return jsonResponse(templates);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/channels/:channelId/templates/:id/enable', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);
            const channelId = Number(context.req.param('channelId'));
            const id = Number(context.req.param('id'));
            const { getOrCreatePlan } = await import('@/lib/db');
            const { getPlanFeatures } = await import('@/lib/services/plan-enforcer');
            const { enableTemplate } = await import('@/lib/services/channel-templates');
            const { recordEvent } = await import('@/lib/events');
            const plan = await getOrCreatePlan(session.storeHash);
            const features = getPlanFeatures(plan.tier);

            if (features.maxChannels === 1 && plan.lockedChannelId !== null && plan.lockedChannelId !== channelId) {
                throw createHttpError(403, 'Free plan is locked to one channel. Upgrade to use additional channels.');
            }

            const channelTemplate = await enableTemplate(session.storeHash, channelId, id, accessToken, plan.tier);

            recordEvent(session.storeHash, 'template.enabled', {
                channelId,
                templateId: id,
            }, plan.tier);

            return jsonResponse(channelTemplate);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/channels/:channelId/templates/:id/disable', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);
            const channelId = Number(context.req.param('channelId'));
            const id = Number(context.req.param('id'));
            const { disableTemplate } = await import('@/lib/services/channel-templates');
            const { recordEvent } = await import('@/lib/events');
            const channelTemplate = await disableTemplate(session.storeHash, channelId, id, accessToken);

            recordEvent(session.storeHash, 'template.disabled', { channelId, templateId: id });

            return jsonResponse(channelTemplate);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/channels/:channelId/templates/:id/update', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);
            const body = await readJson(context.req) as { createNewVersion?: unknown };
            const { updateStoreWidgetTemplate } = await import('@/lib/services/channel-templates');
            const storeTemplate = await updateStoreWidgetTemplate(
                session.storeHash,
                parsePositiveInteger(context.req.param('channelId'), 'channelId'),
                parsePositiveInteger(context.req.param('id'), 'id'),
                accessToken,
                { createNewVersion: body.createNewVersion === true },
            );

            return jsonResponse(storeTemplate);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    // Merchant template authoring was removed in the 2026-05-24 pricing redesign.
    // These routes return 410 Gone so existing clients surface a clear deprecation signal.
    app.get('/api/merchant/templates', () => new Response(JSON.stringify({ error: 'Merchant templates have been removed.' }), { status: 410, headers: { 'content-type': 'application/json' } }));
    app.post('/api/merchant/templates', () => new Response(JSON.stringify({ error: 'Merchant templates have been removed.' }), { status: 410, headers: { 'content-type': 'application/json' } }));
    app.get('/api/merchant/templates/:id', () => new Response(JSON.stringify({ error: 'Merchant templates have been removed.' }), { status: 410, headers: { 'content-type': 'application/json' } }));
    app.put('/api/merchant/templates/:id', () => new Response(JSON.stringify({ error: 'Merchant templates have been removed.' }), { status: 410, headers: { 'content-type': 'application/json' } }));
    app.delete('/api/merchant/templates/:id', () => new Response(JSON.stringify({ error: 'Merchant templates have been removed.' }), { status: 410, headers: { 'content-type': 'application/json' } }));
}
