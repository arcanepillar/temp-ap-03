import { type NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/admin-auth';
import { createHttpError, errorResponse } from '@/lib/http';
import {
    getWidgetTemplate,
    updateWidgetTemplate,
    deleteWidgetTemplate,
} from '@/lib/services/admin-templates';
import { validateTemplateAuthoringInput } from '@/lib/template-authoring';

type Params = { params: Promise<{ id: string }> };
const hasOwn = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key);

export async function GET(request: NextRequest, { params }: Params) {
    try {
        await getAdminSession(request);
        const { id } = await params;
        const template = await getWidgetTemplate(Number(id));
        if (!template) return NextResponse.json({ error: 'Not found' }, { status: 404 });
        return NextResponse.json(template);
    } catch (error) {
        return errorResponse(error);
    }
}

export async function PUT(request: NextRequest, { params }: Params) {
    try {
        await getAdminSession(request);
        const { id } = await params;
        const body = await request.json();
        const data: Parameters<typeof updateWidgetTemplate>[1] = {};

        if (hasOwn(body, 'name')) data.name = body.name;
        if (hasOwn(body, 'slug')) data.slug = body.slug;
        if (hasOwn(body, 'description')) data.description = body.description ?? null;
        if (hasOwn(body, 'thumbnailUrl')) data.thumbnailUrl = body.thumbnailUrl ?? null;
        if (hasOwn(body, 'minTier')) data.minTier = body.minTier;
        if (hasOwn(body, 'isActive')) data.isActive = body.isActive;
        if (hasOwn(body, 'versionNotes')) data.versionNotes = body.versionNotes ?? null;
        if (hasOwn(body, 'compatibilityLevel')) data.compatibilityLevel = body.compatibilityLevel ?? 'safe';
        if (hasOwn(body, 'templateHtml')) data.templateHtml = body.templateHtml;
        if (hasOwn(body, 'templateCss')) data.templateCss = body.templateCss ?? null;
        if (hasOwn(body, 'templateJs')) data.templateJs = body.templateJs ?? null;
        if (hasOwn(body, 'storefrontApiQuery')) data.storefrontApiQuery = body.storefrontApiQuery ?? null;
        if (hasOwn(body, 'schema')) data.schema = body.schema ?? null;

        const shouldValidateAuthoring = ['templateHtml', 'templateCss', 'templateJs', 'storefrontApiQuery', 'schema']
            .some(key => hasOwn(body, key));
        if (shouldValidateAuthoring) {
            const existing = await getWidgetTemplate(Number(id));
            if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });

            const validation = validateTemplateAuthoringInput({
                templateHtml: data.templateHtml ?? existing.templateHtml ?? '',
                templateCss: data.templateCss ?? existing.templateCss ?? null,
                templateJs: data.templateJs ?? existing.templateJs ?? null,
                storefrontApiQuery: data.storefrontApiQuery ?? existing.storefrontApiQuery ?? null,
                schema: data.schema ?? (existing.schema as object | null) ?? null,
            });
            if (validation.errors.length > 0) {
                throw createHttpError(400, validation.errors.map(error => error.message).join(' '));
            }
        }

        const template = await updateWidgetTemplate(Number(id), data);

        return NextResponse.json(template);
    } catch (error) {
        return errorResponse(error);
    }
}

export async function DELETE(request: NextRequest, { params }: Params) {
    try {
        await getAdminSession(request);
        const { id } = await params;
        await deleteWidgetTemplate(Number(id));
        return new NextResponse(null, { status: 204 });
    } catch (error) {
        return errorResponse(error);
    }
}
