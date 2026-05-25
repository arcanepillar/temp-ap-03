/**
 * Merchant-facing page template routes.
 *
 * Lists active page template groups (with plan-gated lock state) and provides
 * the one-click install endpoint available to Pro+ merchants.
 *
 * Install flow:
 *   1. Assert the merchant is on Pro+ (pageTemplates entitlement).
 *   2. Resolve target page — create a new BC page or fetch an existing one.
 *   3. For each item in the page template group (ordered by sortOrder):
 *      - Ensure the template is enabled for the store (auto-enables if not).
 *      - Create a WidgetPlacement for the item's widgetConfigId in item.regionName.
 *   4. Return the list of created placement IDs.
 */
import type { Hono } from 'hono';
import { createHttpError, errorResponse, jsonResponse, parsePositiveInteger } from './http';

const getSession = async (request: Request) => {
    const { getSessionFromRequest } = await import('@/lib/auth');
    return getSessionFromRequest(request);
};

const requireAccessToken = (accessToken: string | null | undefined) => {
    if (!accessToken) throw createHttpError(401, 'Store has no access token.');
    return accessToken;
};

export function registerPageTemplateRoutes(app: Hono) {
    /**
     * GET /api/page-templates
     * Lists all active page template groups annotated with a `locked` flag based
     * on the merchant's current plan tier.
     */
    app.get('/api/page-templates', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const { getOrCreatePlan } = await import('@/lib/db');
            const { listActivePageTemplateGroups } = await import('@/lib/services/admin-page-templates');
            const plan = await getOrCreatePlan(session.storeHash);
            return jsonResponse(await listActivePageTemplateGroups(plan.tier));
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /**
     * POST /api/page-templates/:id/install
     * Installs a page template onto a BC page for the requesting merchant.
     *
     * Body (JSON):
     *   channelId      number   — BC channel to install into
     *   mode           'new' | 'existing'
     *   pageName       string?  — required when mode='new'
     *   pageSlug       string?  — required when mode='new' (used as BC page URL)
     *   existingPageId number?  — required when mode='existing'
     *   regionName     string   — target non-global region on the page template
     */
    app.post('/api/page-templates/:id/install', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);
            const groupId = parsePositiveInteger(context.req.param('id'), 'id');

            const { getOrCreatePlan } = await import('@/lib/db');
            const { canPerformAction } = await import('@/lib/services/plan-enforcer');
            const plan = await getOrCreatePlan(session.storeHash);

            if (!canPerformAction(plan.tier, 'pageTemplates')) {
                throw createHttpError(403, 'Page template installs require a Pro plan or higher.');
            }

            const body = await context.req.json() as {
                channelId: unknown;
                mode: unknown;
                pageName?: unknown;
                pageSlug?: unknown;
                existingPageId?: unknown;
                regionName: unknown;
            };

            if (typeof body.channelId !== 'number') throw createHttpError(400, 'channelId is required.');
            if (body.mode !== 'new' && body.mode !== 'existing') throw createHttpError(400, 'mode must be "new" or "existing".');
            if (typeof body.regionName !== 'string') throw createHttpError(400, 'regionName is required.');

            const channelId = body.channelId;
            const regionName = body.regionName;

            const { bigcommerceClient } = await import('@/lib/auth');
            const bc = bigcommerceClient(accessToken, session.storeHash);

            // ── Resolve the target BC page ──────────────────────────────────
            let pageId: number;
            let pageTemplateFile: string;

            if (body.mode === 'new') {
                if (typeof body.pageName !== 'string') throw createHttpError(400, 'pageName is required for mode="new".');
                if (typeof body.pageSlug !== 'string') throw createHttpError(400, 'pageSlug is required for mode="new".');

                // BC Pages API: POST /v2/pages
                const createRes = await bc.post('/v2/pages', {
                    name: body.pageName,
                    url: `/${body.pageSlug}`,
                    type: 'page',
                    is_visible: false,
                }) as { id: number; template_file?: string };

                pageId = createRes.id;
                // BC returns a template_file for custom pages; default to the standard layout.
                pageTemplateFile = createRes.template_file ?? 'pages/custom';
            } else {
                if (typeof body.existingPageId !== 'number') throw createHttpError(400, 'existingPageId is required for mode="existing".');

                const pageRes = await bc.get(`/v2/pages/${body.existingPageId}`) as { id: number; template_file?: string };
                pageId = pageRes.id;
                pageTemplateFile = pageRes.template_file ?? 'pages/custom';
            }

            // ── Load the page template group ────────────────────────────────
            const { getPageTemplateGroup } = await import('@/lib/services/admin-page-templates');
            const group = await getPageTemplateGroup(groupId);

            if (!group.isActive) throw createHttpError(404, 'Page template group not found.');

            // ── Install each item ───────────────────────────────────────────
            const { enableTemplate } = await import('@/lib/services/channel-templates');
            const { createPlacement } = await import('@/lib/services/placements');

            const placementIds: number[] = [];

            for (const item of group.items) {
                // Auto-enable the underlying widget template for this store if not already.
                // enableTemplate is idempotent — safe to call even if already enabled.
                await enableTemplate(session.storeHash, channelId, item.widgetConfigId, accessToken, plan.tier).catch(
                    (err: unknown) => {
                        // Re-throw plan gate errors (403) — don't swallow them.
                        if (err && typeof err === 'object' && 'status' in err && (err as { status: number }).status === 403) {
                            throw err;
                        }
                        // Non-fatal: if the template is already enabled the upsert succeeds;
                        // other BC provisioning errors should not block the install.
                    },
                );

                const placement = await createPlacement(session.storeHash, accessToken, {
                    channelId,
                    pageTemplate: pageTemplateFile,
                    entityId: String(pageId),
                    regionName: item.regionName,
                    widgetConfigId: item.widgetConfigId,
                    sortOrder: item.sortOrder,
                });

                placementIds.push(placement.id);
            }

            return jsonResponse({ pageId, pageTemplateFile, regionName, placementIds }, 201);
        } catch (error) {
            return errorResponse(context, error);
        }
    });
}
