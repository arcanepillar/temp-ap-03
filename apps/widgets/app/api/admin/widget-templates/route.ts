import { type NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/admin-auth';
import { createHttpError, errorResponse } from '@/lib/http';
import { listWidgetTemplates, createWidgetTemplate } from '@/lib/services/admin-templates';
import { validateTemplateAuthoringInput } from '@/lib/template-authoring';

export async function GET(request: NextRequest) {
    try {
        await getAdminSession(request);
        const templates = await listWidgetTemplates();
        return NextResponse.json(templates);
    } catch (error) {
        return errorResponse(error);
    }
}

export async function POST(request: NextRequest) {
    try {
        await getAdminSession(request);
        const body = await request.json();

        const { name, slug, description, thumbnailUrl, minTier, isActive,
                versionNotes, compatibilityLevel,
                templateHtml, templateCss, templateJs, storefrontApiQuery, schema } = body;

        if (!name || !slug) {
            return NextResponse.json({ error: 'name and slug are required' }, { status: 400 });
        }

        const validation = validateTemplateAuthoringInput({
            templateHtml: templateHtml ?? '',
            templateCss: templateCss ?? null,
            templateJs: templateJs ?? null,
            storefrontApiQuery: storefrontApiQuery ?? null,
            schema: schema ?? null,
        });
        if (validation.errors.length > 0) {
            throw createHttpError(400, validation.errors.map(error => error.message).join(' '));
        }

        const template = await createWidgetTemplate({
            name,
            slug,
            description: description ?? null,
            thumbnailUrl: thumbnailUrl ?? null,
            minTier: minTier ?? 'free',
            isActive: isActive ?? true,
            versionNotes: versionNotes ?? null,
            compatibilityLevel: compatibilityLevel ?? 'safe',
            templateHtml: templateHtml ?? '',
            templateCss: templateCss ?? null,
            templateJs: templateJs ?? null,
            storefrontApiQuery: storefrontApiQuery ?? null,
            schema: schema ?? null,
        });

        return NextResponse.json(template, { status: 201 });
    } catch (error) {
        return errorResponse(error);
    }
}
