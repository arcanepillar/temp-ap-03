import type { Hono } from 'hono';
import type {
    createWidgetConfig,
    createWidgetTemplate,
    updateWidgetConfig,
    updateWidgetTemplate,
} from '@/lib/services/admin-templates';
import { createHttpError, errorResponse, jsonResponse } from './http';

type WidgetTemplateCreateData = Parameters<typeof createWidgetTemplate>[0];
type WidgetTemplateUpdateData = Parameters<typeof updateWidgetTemplate>[1];
type WidgetConfigCreateData = Parameters<typeof createWidgetConfig>[0];
type WidgetConfigUpdateData = Parameters<typeof updateWidgetConfig>[1];

const hasOwn = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key);

const getAdminSession = async (request: Request) => {
    const { getAdminSessionFromRequest } = await import('@/lib/admin-auth');
    return getAdminSessionFromRequest(request);
};

const validateAuthoringInput = async (input: {
    schema: unknown;
    storefrontApiQuery: unknown;
    templateCss: unknown;
    templateHtml: unknown;
    templateJs: unknown;
}) => {
    const { validateTemplateAuthoringInput } = await import('@/lib/template-authoring');
    const validation = validateTemplateAuthoringInput({
        templateHtml: (input.templateHtml ?? '') as string,
        templateCss: (input.templateCss ?? null) as string | null,
        templateJs: (input.templateJs ?? null) as string | null,
        storefrontApiQuery: (input.storefrontApiQuery ?? null) as string | null,
        schema: input.schema ?? null,
    });

    if (validation.errors.length > 0) {
        throw createHttpError(400, validation.errors.map((error) => error.message).join(' '));
    }
};

const buildCreateTemplateData = (body: Record<string, unknown>): WidgetTemplateCreateData => ({
    name: body.name as string,
    slug: body.slug as string,
    description: (body.description ?? null) as string | null,
    thumbnailUrl: (body.thumbnailUrl ?? null) as string | null,
    minTier: (body.minTier ?? 'free') as string,
    isActive: (body.isActive ?? true) as boolean,
    versionNotes: (body.versionNotes ?? null) as string | null,
    compatibilityLevel: (body.compatibilityLevel ?? 'safe') as string,
    templateHtml: (body.templateHtml ?? '') as string,
    templateCss: (body.templateCss ?? null) as string | null,
    templateJs: (body.templateJs ?? null) as string | null,
    storefrontApiQuery: (body.storefrontApiQuery ?? null) as string | null,
    schema: (body.schema ?? null) as object | null,
});

const buildCreateConfigData = (
    widgetTemplateId: number,
    body: Record<string, unknown>,
): WidgetConfigCreateData => ({
    widgetTemplateId,
    name: body.name as string,
    description: (body.description ?? null) as string | null,
    previewImageUrl: (body.previewImageUrl ?? null) as string | null,
    configJson: body.configJson as object,
    styleJson: (body.styleJson ?? null) as object | null,
    isActive: (body.isActive ?? true) as boolean,
});

export function registerWidgetsAdminRoutes(app: Hono) {
    app.get('/api/admin/widget-templates', async (context) => {
        try {
            await getAdminSession(context.req.raw);
            const { listWidgetTemplates } = await import('@/lib/services/admin-templates');
            return jsonResponse(await listWidgetTemplates());
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/admin/widget-templates', async (context) => {
        try {
            await getAdminSession(context.req.raw);
            const body = await context.req.json() as Record<string, unknown>;

            if (!body.name || !body.slug) {
                return jsonResponse({ error: 'name and slug are required' }, 400);
            }

            await validateAuthoringInput(body as Parameters<typeof validateAuthoringInput>[0]);

            const { createWidgetTemplate } = await import('@/lib/services/admin-templates');
            return jsonResponse(await createWidgetTemplate(buildCreateTemplateData(body)), 201);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.get('/api/admin/widget-templates/:id/configs', async (context) => {
        try {
            await getAdminSession(context.req.raw);
            const { listWidgetConfigs } = await import('@/lib/services/admin-templates');
            return jsonResponse(await listWidgetConfigs(Number(context.req.param('id'))));
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/admin/widget-templates/:id/configs', async (context) => {
        try {
            await getAdminSession(context.req.raw);
            const body = await context.req.json() as Record<string, unknown>;

            if (!body.name || !body.configJson) {
                return jsonResponse({ error: 'name and configJson are required' }, 400);
            }

            const { createWidgetConfig } = await import('@/lib/services/admin-templates');
            return jsonResponse(
                await createWidgetConfig(buildCreateConfigData(Number(context.req.param('id')), body)),
                201,
            );
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.put('/api/admin/widget-templates/:id/configs/:cid', async (context) => {
        try {
            await getAdminSession(context.req.raw);
            const body = await context.req.json() as Record<string, unknown>;
            const data: WidgetConfigUpdateData = {};

            if (hasOwn(body, 'name')) data.name = body.name as string;
            if (hasOwn(body, 'description')) data.description = (body.description ?? null) as string | null;
            if (hasOwn(body, 'previewImageUrl')) data.previewImageUrl = (body.previewImageUrl ?? null) as string | null;
            if (hasOwn(body, 'configJson')) data.configJson = body.configJson as object;
            if (hasOwn(body, 'styleJson')) data.styleJson = (body.styleJson ?? null) as object | null;
            if (hasOwn(body, 'isActive')) data.isActive = body.isActive as boolean;

            const { updateWidgetConfig } = await import('@/lib/services/admin-templates');
            return jsonResponse(await updateWidgetConfig(Number(context.req.param('cid')), data));
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.delete('/api/admin/widget-templates/:id/configs/:cid', async (context) => {
        try {
            await getAdminSession(context.req.raw);
            const { deleteWidgetConfig } = await import('@/lib/services/admin-templates');
            await deleteWidgetConfig(Number(context.req.param('cid')));
            return new Response(null, { status: 204 });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.get('/api/admin/widget-templates/:id', async (context) => {
        try {
            await getAdminSession(context.req.raw);
            const { getWidgetTemplate } = await import('@/lib/services/admin-templates');
            const template = await getWidgetTemplate(Number(context.req.param('id')));
            if (!template) return jsonResponse({ error: 'Not found' }, 404);
            return jsonResponse(template);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.put('/api/admin/widget-templates/:id', async (context) => {
        try {
            await getAdminSession(context.req.raw);
            const id = Number(context.req.param('id'));
            const body = await context.req.json() as Record<string, unknown>;
            const data: WidgetTemplateUpdateData = {};

            if (hasOwn(body, 'name')) data.name = body.name as string;
            if (hasOwn(body, 'slug')) data.slug = body.slug as string;
            if (hasOwn(body, 'description')) data.description = (body.description ?? null) as string | null;
            if (hasOwn(body, 'thumbnailUrl')) data.thumbnailUrl = (body.thumbnailUrl ?? null) as string | null;
            if (hasOwn(body, 'minTier')) data.minTier = body.minTier as string;
            if (hasOwn(body, 'isActive')) data.isActive = body.isActive as boolean;
            if (hasOwn(body, 'versionNotes')) data.versionNotes = (body.versionNotes ?? null) as string | null;
            if (hasOwn(body, 'compatibilityLevel')) data.compatibilityLevel = (body.compatibilityLevel ?? 'safe') as string;
            if (hasOwn(body, 'templateHtml')) data.templateHtml = body.templateHtml as string;
            if (hasOwn(body, 'templateCss')) data.templateCss = (body.templateCss ?? null) as string | null;
            if (hasOwn(body, 'templateJs')) data.templateJs = (body.templateJs ?? null) as string | null;
            if (hasOwn(body, 'storefrontApiQuery')) data.storefrontApiQuery = (body.storefrontApiQuery ?? null) as string | null;
            if (hasOwn(body, 'schema')) data.schema = (body.schema ?? null) as object | null;

            const shouldValidateAuthoring = ['templateHtml', 'templateCss', 'templateJs', 'storefrontApiQuery', 'schema']
                .some((key) => hasOwn(body, key));
            const { getWidgetTemplate, updateWidgetTemplate } = await import('@/lib/services/admin-templates');

            if (shouldValidateAuthoring) {
                const existing = await getWidgetTemplate(id);
                if (!existing) return jsonResponse({ error: 'Not found' }, 404);

                await validateAuthoringInput({
                    templateHtml: data.templateHtml ?? existing.templateHtml ?? '',
                    templateCss: data.templateCss ?? existing.templateCss ?? null,
                    templateJs: data.templateJs ?? existing.templateJs ?? null,
                    storefrontApiQuery: data.storefrontApiQuery ?? existing.storefrontApiQuery ?? null,
                    schema: data.schema ?? (existing.schema as object | null) ?? null,
                });
            }

            return jsonResponse(await updateWidgetTemplate(id, data));
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.delete('/api/admin/widget-templates/:id', async (context) => {
        try {
            await getAdminSession(context.req.raw);
            const { deleteWidgetTemplate } = await import('@/lib/services/admin-templates');
            await deleteWidgetTemplate(Number(context.req.param('id')));
            return new Response(null, { status: 204 });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    // ── Page template group admin CRUD ────────────────────────────────────────

    app.get('/api/admin/page-templates', async (context) => {
        try {
            await getAdminSession(context.req.raw);
            const { listPageTemplateGroups } = await import('@/lib/services/admin-page-templates');
            return jsonResponse(await listPageTemplateGroups());
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/admin/page-templates', async (context) => {
        try {
            await getAdminSession(context.req.raw);
            const body = await context.req.json() as Record<string, unknown>;
            if (!body.name || typeof body.name !== 'string') {
                return jsonResponse({ error: 'name is required' }, 400);
            }
            if (!body.slug || typeof body.slug !== 'string') {
                return jsonResponse({ error: 'slug is required' }, 400);
            }
            const { createPageTemplateGroup } = await import('@/lib/services/admin-page-templates');
            return jsonResponse(await createPageTemplateGroup({
                name: body.name,
                slug: body.slug,
                description: (body.description ?? null) as string | null,
                thumbnailUrl: (body.thumbnailUrl ?? null) as string | null,
                minTier: (body.minTier ?? 'pro') as string,
                isActive: (body.isActive ?? true) as boolean,
            }), 201);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.get('/api/admin/page-templates/:id', async (context) => {
        try {
            await getAdminSession(context.req.raw);
            const { getPageTemplateGroup } = await import('@/lib/services/admin-page-templates');
            return jsonResponse(await getPageTemplateGroup(Number(context.req.param('id'))));
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.patch('/api/admin/page-templates/:id', async (context) => {
        try {
            await getAdminSession(context.req.raw);
            const id = Number(context.req.param('id'));
            const body = await context.req.json() as Record<string, unknown>;
            const data: Record<string, unknown> = {};
            if (hasOwn(body, 'name')) data.name = body.name as string;
            if (hasOwn(body, 'slug')) data.slug = body.slug as string;
            if (hasOwn(body, 'description')) data.description = (body.description ?? null) as string | null;
            if (hasOwn(body, 'thumbnailUrl')) data.thumbnailUrl = (body.thumbnailUrl ?? null) as string | null;
            if (hasOwn(body, 'minTier')) data.minTier = body.minTier as string;
            if (hasOwn(body, 'isActive')) data.isActive = body.isActive as boolean;
            const { updatePageTemplateGroup } = await import('@/lib/services/admin-page-templates');
            return jsonResponse(await updatePageTemplateGroup(id, data));
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.delete('/api/admin/page-templates/:id', async (context) => {
        try {
            await getAdminSession(context.req.raw);
            const { deletePageTemplateGroup } = await import('@/lib/services/admin-page-templates');
            await deletePageTemplateGroup(Number(context.req.param('id')));
            return new Response(null, { status: 204 });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/admin/page-templates/:id/items', async (context) => {
        try {
            await getAdminSession(context.req.raw);
            const pageTemplateGroupId = Number(context.req.param('id'));
            const body = await context.req.json() as Record<string, unknown>;
            if (!body.widgetConfigId || typeof body.widgetConfigId !== 'number') {
                return jsonResponse({ error: 'widgetConfigId is required' }, 400);
            }
            if (!body.regionName || typeof body.regionName !== 'string') {
                return jsonResponse({ error: 'regionName is required' }, 400);
            }
            const { addPageTemplateGroupItem } = await import('@/lib/services/admin-page-templates');
            return jsonResponse(await addPageTemplateGroupItem(pageTemplateGroupId, {
                widgetConfigId: body.widgetConfigId,
                regionName: body.regionName,
                sortOrder: typeof body.sortOrder === 'number' ? body.sortOrder : 0,
            }), 201);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.delete('/api/admin/page-templates/:id/items/:itemId', async (context) => {
        try {
            await getAdminSession(context.req.raw);
            const { removePageTemplateGroupItem } = await import('@/lib/services/admin-page-templates');
            await removePageTemplateGroupItem(Number(context.req.param('itemId')));
            return new Response(null, { status: 204 });
        } catch (error) {
            return errorResponse(context, error);
        }
    });
}
