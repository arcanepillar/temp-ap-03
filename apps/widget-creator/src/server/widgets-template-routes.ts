/**
 * @module server/widgets-template-routes
 *
 * CRUD routes for merchant widget templates. All write operations authenticate via the
 * app session and pass the store's BC access token to the underlying service functions,
 * which use it to call the BC Widgets API (create/update/delete widget templates in BC).
 *
 * Route summary:
 * - GET    /api/merchant/templates                       — list templates for a store
 * - POST   /api/merchant/templates                       — create a new template
 * - POST   /api/merchant/templates/import                — import a template from an export file
 * - GET    /api/merchant/templates/:id                   — get a single template for editing
 * - GET    /api/merchant/templates/:id/export            — export a template as JSON
 * - GET    /api/merchant/templates/:id/versions          — list retained version history
 * - POST   /api/merchant/templates/:id/versions/:versionId/rollback — rollback to a version
 * - PUT    /api/merchant/templates/:id                   — update template content + metadata
 * - DELETE /api/merchant/templates/:id                   — delete template from BC and DB
 */
import type { Hono } from 'hono';
import { createHttpError, errorResponse, jsonResponse, parsePositiveInteger } from './http';
import type { MerchantTemplateExport } from '@/lib/services/merchant-templates';

const getSession = async (request: Request) => {
    const { getSessionFromRequest } = await import('@/lib/auth');
    return getSessionFromRequest(request);
};

const requireAccessToken = (accessToken: string | null | undefined, message = 'Store has no access token.') => {
    if (!accessToken) throw createHttpError(401, message);
    return accessToken;
};

const getSearchParams = (request: Request) => new URL(request.url).searchParams;

/**
 * Validates the template authoring fields (HTML, CSS, JS, query, schema) using the shared
 * `validateTemplateAuthoringInput` function. Throws an HTTP 400 if any errors are found,
 * joining all error messages into a single response string.
 */
const validateAuthoringInput = async (body: Record<string, unknown>) => {
    const { validateTemplateAuthoringInput } = await import('@/lib/template-authoring');
    const validation = validateTemplateAuthoringInput({
        templateHtml: typeof body.templateHtml === 'string' ? body.templateHtml : '',
        templateCss: typeof body.templateCss === 'string' ? body.templateCss : null,
        templateJs: typeof body.templateJs === 'string' ? body.templateJs : null,
        storefrontApiQuery: typeof body.storefrontApiQuery === 'string' ? body.storefrontApiQuery : null,
        schema: body.schema && typeof body.schema === 'object' ? body.schema : null,
    });

    if (validation.errors.length > 0) {
        throw createHttpError(400, validation.errors.map((error) => error.message).join(' '));
    }
};

/**
 * Extracts and type-narrows the merchant template input fields from a raw JSON request body.
 * All fields are coerced to their expected types (null for missing strings) so the service
 * layer receives a consistent shape regardless of what the client sends.
 */
const buildMerchantTemplateInput = (body: Record<string, unknown>) => ({
    description: typeof body.description === 'string' ? body.description : null,
    name: body.name as string,
    schema: body.schema && typeof body.schema === 'object' ? body.schema : null,
    storefrontApiQuery: typeof body.storefrontApiQuery === 'string' ? body.storefrontApiQuery : null,
    templateCss: typeof body.templateCss === 'string' ? body.templateCss : null,
    templateHtml: typeof body.templateHtml === 'string' ? body.templateHtml : '',
    templateJs: typeof body.templateJs === 'string' ? body.templateJs : null,
});

/**
 * Extracts and normalizes a `MerchantTemplateExport` object from the import request body.
 * `exportedAt` defaults to now when absent so imports from older export formats without
 * a timestamp don't fail validation.
 */
const extractImportedTemplate = (body: Record<string, unknown>) => {
    const template = body.template && typeof body.template === 'object'
        ? body.template as Record<string, unknown>
        : {};

    return {
        exportedAt: typeof body.exportedAt === 'string' ? body.exportedAt : new Date().toISOString(),
        formatVersion: body.formatVersion,
        sourceApp: body.sourceApp,
        template: buildMerchantTemplateInput(template),
    } as MerchantTemplateExport;
};

/** Registers all merchant widget template routes on the Hono application instance. */
export function registerWidgetsTemplateRoutes(app: Hono) {
    app.get('/api/merchant/templates', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const channelIdParam = getSearchParams(context.req.raw).get('channel_id');
            const channelId = channelIdParam
                ? parsePositiveInteger(channelIdParam, 'channel_id')
                : undefined;
            const { listMerchantTemplates } = await import('@/lib/services/merchant-templates');
            const templates = await listMerchantTemplates(session.storeHash, channelId);

            return jsonResponse(templates);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/merchant/templates', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken, 'Missing access token.');
            const { getOrCreatePlan } = await import('@/lib/db');
            const plan = await getOrCreatePlan(session.storeHash);

            const body = await context.req.json() as Record<string, unknown>;
            const name = typeof body.name === 'string' ? body.name.trim() : '';
            if (!name) {
                throw createHttpError(400, 'name is required.');
            }
            body.name = name;
            await validateAuthoringInput(body);

            const { createMerchantTemplate } = await import('@/lib/services/merchant-templates');
            const template = await createMerchantTemplate(
                session.storeHash,
                accessToken,
                buildMerchantTemplateInput(body),
                plan.tier,
                session.user.id,
            );

            const { recordEvent } = await import('@/lib/events');
            recordEvent(session.storeHash, 'template.created', { templateId: template.id }, plan.tier);

            return jsonResponse(template, 201);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/merchant/templates/import', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken, 'Missing access token.');
            const { getOrCreatePlan } = await import('@/lib/db');
            const plan = await getOrCreatePlan(session.storeHash);

            const body = await context.req.json() as Record<string, unknown>;
            const importedTemplate = extractImportedTemplate(body);
            const importedName = typeof importedTemplate.template.name === 'string' ? importedTemplate.template.name.trim() : '';
            if (!importedName) {
                throw createHttpError(400, 'name is required.');
            }
            importedTemplate.template.name = importedName;
            await validateAuthoringInput(importedTemplate.template as unknown as Record<string, unknown>);

            const { importMerchantTemplate } = await import('@/lib/services/merchant-templates');
            const template = await importMerchantTemplate(
                session.storeHash,
                accessToken,
                importedTemplate,
                plan.tier,
                session.user.id,
            );

            const { recordEvent } = await import('@/lib/events');
            recordEvent(session.storeHash, 'template.imported', { templateId: template.id }, plan.tier);

            return jsonResponse(template, 201);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.get('/api/merchant/templates/:id', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken, 'Missing access token.');

            const channelIdParam = getSearchParams(context.req.raw).get('channel_id');
            const channelId = channelIdParam
                ? parsePositiveInteger(channelIdParam, 'channel_id')
                : undefined;
            const { getMerchantTemplateForEdit } = await import('@/lib/services/merchant-templates');
            const template = await getMerchantTemplateForEdit(
                session.storeHash,
                parsePositiveInteger(context.req.param('id'), 'template id'),
                accessToken,
                channelId,
            );

            return jsonResponse(template);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.get('/api/merchant/templates/:id/export', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken, 'Missing access token.');
            const { getOrCreatePlan } = await import('@/lib/db');
            const plan = await getOrCreatePlan(session.storeHash);
            const templateId = parsePositiveInteger(context.req.param('id'), 'template id');
            const { exportMerchantTemplate } = await import('@/lib/services/merchant-templates');
            const exportedTemplate = await exportMerchantTemplate(
                session.storeHash,
                templateId,
                accessToken,
                plan.tier,
            );

            const { recordEvent } = await import('@/lib/events');
            recordEvent(session.storeHash, 'template.exported', { templateId }, plan.tier);

            return jsonResponse(exportedTemplate);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.get('/api/merchant/templates/:id/versions', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const { getOrCreatePlan } = await import('@/lib/db');
            const plan = await getOrCreatePlan(session.storeHash);
            const { listMerchantTemplateVersions } = await import('@/lib/services/merchant-templates');
            const versions = await listMerchantTemplateVersions(
                session.storeHash,
                parsePositiveInteger(context.req.param('id'), 'template id'),
                plan.tier,
            );

            return jsonResponse(versions);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/merchant/templates/:id/versions/:versionId/rollback', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken, 'Missing access token.');
            const { getOrCreatePlan } = await import('@/lib/db');
            const plan = await getOrCreatePlan(session.storeHash);
            const templateId = parsePositiveInteger(context.req.param('id'), 'template id');
            const versionId = parsePositiveInteger(context.req.param('versionId'), 'version id');
            const { rollbackMerchantTemplate } = await import('@/lib/services/merchant-templates');
            const template = await rollbackMerchantTemplate(
                session.storeHash,
                templateId,
                versionId,
                accessToken,
                plan.tier,
                session.user.id,
            );

            const { recordEvent } = await import('@/lib/events');
            recordEvent(session.storeHash, 'template.rollback', { templateId, versionId }, plan.tier);

            return jsonResponse(template);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.put('/api/merchant/templates/:id', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken, 'Missing access token.');
            const { getOrCreatePlan } = await import('@/lib/db');
            const plan = await getOrCreatePlan(session.storeHash);

            const body = await context.req.json() as Record<string, unknown>;
            const name = typeof body.name === 'string' ? body.name.trim() : '';
            if (!name) {
                throw createHttpError(400, 'name is required.');
            }
            body.name = name;
            await validateAuthoringInput(body);

            const templateId = parsePositiveInteger(context.req.param('id'), 'template id');
            const { updateMerchantTemplate } = await import('@/lib/services/merchant-templates');
            const template = await updateMerchantTemplate(
                session.storeHash,
                templateId,
                accessToken,
                buildMerchantTemplateInput(body),
                plan.tier,
                session.user.id,
            );

            const { recordEvent } = await import('@/lib/events');
            recordEvent(session.storeHash, 'template.updated', { templateId }, plan.tier);

            return jsonResponse(template);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.delete('/api/merchant/templates/:id', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const accessToken = requireAccessToken(session.accessToken, 'Missing access token.');
            const templateId = parsePositiveInteger(context.req.param('id'), 'template id');
            const { deleteMerchantTemplate } = await import('@/lib/services/merchant-templates');
            await deleteMerchantTemplate(
                session.storeHash,
                templateId,
                accessToken,
            );

            const { recordEvent } = await import('@/lib/events');
            recordEvent(session.storeHash, 'template.deleted', { templateId });

            return new Response(null, { status: 204 });
        } catch (error) {
            return errorResponse(context, error);
        }
    });
}
