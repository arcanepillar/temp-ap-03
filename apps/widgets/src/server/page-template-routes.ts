/**
 * Merchant-facing page template routes.
 *
 * Page templates are admin-curated full-page widget snapshots. Pro+ merchants
 * browse the template library, bulk-enable required widget templates, then apply
 * a template to a BC page by choosing a page and a non-global region.
 *
 * Apply flow:
 *   1. Assert merchant is on Pro+ (pageTemplates entitlement).
 *   2. Resolve target page — create a new BC page or fetch an existing one.
 *   3. Load the PageTemplate with dependencies.
 *   4. Verify all dependency widget templates are enabled for the store+channel.
 *   5. Build UUID replacement map (placeholderUuid → store bcTemplateUuid).
 *   6. Replace UUIDs in the templateBody children array.
 *   7. PUT /content/page-widgets/{pageId} with the transformed children in the
 *      merchant's chosen region.
 *
 * Bulk-enable flow:
 *   1. Assert Pro+ entitlement.
 *   2. Call enableTemplate for each dependency (idempotent).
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
     * Lists all active page templates annotated with:
     *   - `locked`: true when merchant plan is below Pro
     *   - `dependencies[].enabled`: true when the widget template is enabled for the
     *     requesting store+channel (so the UI can show readiness status per-dependency)
     */
    app.get('/api/page-templates', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const channelId = Number(context.req.query('channel_id') ?? 0);

            const { getOrCreatePlan } = await import('@/lib/db');
            const { listActivePageTemplates } = await import('@/lib/services/admin-page-templates');

            const plan = await getOrCreatePlan(session.storeHash);
            return jsonResponse(
                await listActivePageTemplates(plan.tier, session.storeHash, channelId),
            );
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /**
     * POST /api/page-templates/:id/apply
     * Applies a page template to a BC page for the requesting merchant.
     *
     * Body (JSON):
     *   channelId      number   — BC channel context
     *   mode           'new' | 'existing'
     *   pageName       string?  — required when mode='new'
     *   pageSlug       string?  — required when mode='new' (used as BC page URL path)
     *   existingPageId number?  — required when mode='existing'
     *   regionName     string   — non-global region in the page's theme template
     */
    app.post('/api/page-templates/:id/apply', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);
            const templateId = parsePositiveInteger(context.req.param('id'), 'id');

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
            if (body.mode !== 'new' && body.mode !== 'existing') {
                throw createHttpError(400, 'mode must be "new" or "existing".');
            }
            if (typeof body.regionName !== 'string' || !body.regionName) {
                throw createHttpError(400, 'regionName is required.');
            }

            const { channelId, regionName } = body;

            const { createPage, getPage } = await import('@/lib/services/bigcommerce-content');

            // ── Resolve target BC page ──────────────────────────────────────
            let pageId: number;
            let pageTemplateFile: string;

            if (body.mode === 'new') {
                if (typeof body.pageName !== 'string' || !body.pageName) {
                    throw createHttpError(400, 'pageName is required for mode="new".');
                }
                if (typeof body.pageSlug !== 'string' || !body.pageSlug) {
                    throw createHttpError(400, 'pageSlug is required for mode="new".');
                }

                const created = await createPage(
                    accessToken,
                    session.storeHash,
                    channelId,
                    body.pageName,
                    body.pageSlug,
                );
                pageId = created.id;
                pageTemplateFile = created.template_file;
            } else {
                if (typeof body.existingPageId !== 'number') {
                    throw createHttpError(400, 'existingPageId is required for mode="existing".');
                }

                const fetched = await getPage(
                    accessToken,
                    session.storeHash,
                    channelId,
                    body.existingPageId,
                );
                pageId = fetched.id;
                pageTemplateFile = fetched.template_file;
            }

            // ── Load the page template and its dependencies ─────────────────
            const { getPageTemplate, replaceWidgetUuids } = await import('@/lib/services/admin-page-templates');
            const template = await getPageTemplate(templateId);

            if (!template.isActive) throw createHttpError(404, 'Page template not found.');

            // ── Verify all dependencies are enabled for this store+channel ──
            if (template.dependencies.length > 0) {
                const { default: prismaClient } = await import('@/lib/prisma');
                const widgetTemplateIds = template.dependencies.map((d) => d.widgetTemplateId);

                const enabledRecords = await prismaClient.channelTemplate.findMany({
                    where: {
                        storeHash: session.storeHash,
                        channelId,
                        widgetTemplateId: { in: widgetTemplateIds },
                        enabled: true,
                    },
                    select: { widgetTemplateId: true },
                });
                const enabledSet = new Set(enabledRecords.map((r) => r.widgetTemplateId));

                const missing = template.dependencies
                    .filter((d) => !enabledSet.has(d.widgetTemplateId))
                    .map((d) => d.widgetTemplate.name);

                if (missing.length > 0) {
                    throw createHttpError(
                        409,
                        `The following widget templates must be enabled before applying this template: ${missing.join(', ')}.`,
                    );
                }
            }

            // ── Build UUID replacement map ───────────────────────────────────
            const { default: prismaClient } = await import('@/lib/prisma');
            const storeInstances = await prismaClient.storeWidgetTemplate.findMany({
                where: {
                    storeHash: session.storeHash,
                    widgetTemplateId: { in: template.dependencies.map((d) => d.widgetTemplateId) },
                },
                select: { widgetTemplateId: true, bcTemplateUuid: true },
            });
            const storeUuidMap = new Map(storeInstances.map((s) => [s.widgetTemplateId, s.bcTemplateUuid]));

            const replacements = template.dependencies
                .filter((d) => d.placeholderUuid && storeUuidMap.has(d.widgetTemplateId))
                .map((d) => ({
                    from: d.placeholderUuid!,
                    to: storeUuidMap.get(d.widgetTemplateId)!,
                }));

            // ── Replace UUIDs and apply to BC ────────────────────────────────
            const replacedBody = replaceWidgetUuids(template.templateBody as object, replacements);
            const children = Array.isArray(replacedBody) ? replacedBody : [replacedBody];

            const { applyPageWidgets } = await import('@/lib/services/bigcommerce-content');
            // BC's page-widgets API addresses pages by template_file (not page DB id).
            await applyPageWidgets(
                accessToken,
                session.storeHash,
                channelId,
                pageTemplateFile,
                regionName,
                children,
            );

            const { recordEvent } = await import('@/lib/events');
            recordEvent(session.storeHash, 'page.installed', {
                groupId: templateId,
                channelId,
                pageId,
                placementCount: 0,
            }, plan.tier);

            return jsonResponse({ pageId, pageTemplateFile, regionName }, 201);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /**
     * POST /api/page-templates/:id/bulk-enable
     * Enables all widget template dependencies for this page template in the
     * requesting merchant's store and channel.
     *
     * Body (JSON):
     *   channelId  number  — BC channel to enable the templates for
     *
     * Idempotent — safe to call if some or all are already enabled.
     * Returns the list of widget template IDs that are now enabled.
     */
    app.post('/api/page-templates/:id/bulk-enable', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken);
            const templateId = parsePositiveInteger(context.req.param('id'), 'id');

            const { getOrCreatePlan } = await import('@/lib/db');
            const { canPerformAction } = await import('@/lib/services/plan-enforcer');
            const plan = await getOrCreatePlan(session.storeHash);

            if (!canPerformAction(plan.tier, 'pageTemplates')) {
                throw createHttpError(403, 'Page template installs require a Pro plan or higher.');
            }

            const body = await context.req.json() as { channelId: unknown };
            if (typeof body.channelId !== 'number') throw createHttpError(400, 'channelId is required.');

            const { getPageTemplate } = await import('@/lib/services/admin-page-templates');
            const { enableTemplate } = await import('@/lib/services/channel-templates');

            const template = await getPageTemplate(templateId);
            const enabledIds: number[] = [];

            for (const dep of template.dependencies) {
                try {
                    await enableTemplate(
                        session.storeHash,
                        body.channelId,
                        dep.widgetTemplateId,
                        accessToken,
                        plan.tier,
                    );
                    enabledIds.push(dep.widgetTemplateId);
                } catch (err) {
                    // Re-throw plan gate errors (403) so the merchant knows why bulk-enable failed.
                    if (err && typeof err === 'object' && 'status' in err && (err as { status: number }).status === 403) {
                        throw err;
                    }
                    // Other provisioning errors (BC API transient failures) shouldn't abort the whole batch;
                    // the UI will show which templates are still unmet after the operation.
                }
            }

            return jsonResponse({ enabledWidgetTemplateIds: enabledIds });
        } catch (error) {
            return errorResponse(context, error);
        }
    });
}
