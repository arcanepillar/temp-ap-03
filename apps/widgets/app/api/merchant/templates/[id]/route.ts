import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { createHttpError, handleApiError, parsePositiveInteger } from '@/lib/http';
import { getOrCreatePlan } from '@/lib/db';
import { canPerformAction } from '@/lib/services/plan-enforcer';
import {
    deleteMerchantTemplate,
    getMerchantTemplateForEdit,
    updateMerchantTemplate,
} from '@/lib/services/merchant-templates';
import { validateTemplateAuthoringInput } from '@/lib/template-authoring';

interface Params { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, { params }: Params) {
    try {
        const session = await getSession(request);
        if (!session.accessToken) throw createHttpError(401, 'Missing access token.');

        const plan = await getOrCreatePlan(session.storeHash);
        if (!canPerformAction(plan.tier, 'merchantTemplates')) {
            throw createHttpError(403, 'Merchant templates require a Plus plan or higher.');
        }

        const { id } = await params;
        const templateId = parsePositiveInteger(id, 'template id');
        const channelIdParam = request.nextUrl.searchParams.get('channel_id');
        const channelId = channelIdParam
            ? parsePositiveInteger(channelIdParam, 'channel_id')
            : undefined;

        const template = await getMerchantTemplateForEdit(
            session.storeHash,
            templateId,
            session.accessToken,
            channelId,
        );
        return NextResponse.json(template);
    } catch (err) {
        return handleApiError(err);
    }
}

export async function PUT(request: NextRequest, { params }: Params) {
    try {
        const session = await getSession(request);
        if (!session.accessToken) throw createHttpError(401, 'Missing access token.');

        const plan = await getOrCreatePlan(session.storeHash);
        if (!canPerformAction(plan.tier, 'merchantTemplates')) {
            throw createHttpError(403, 'Merchant templates require a Plus plan or higher.');
        }

        const { id } = await params;
        const templateId = parsePositiveInteger(id, 'template id');
        const body = await request.json();
        const { name, description, templateHtml, templateCss, templateJs, storefrontApiQuery, schema } = body;

        if (!name || typeof name !== 'string') {
            throw createHttpError(400, 'name is required.');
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

        const template = await updateMerchantTemplate(session.storeHash, templateId, session.accessToken, {
            name,
            description: description ?? null,
            templateHtml: templateHtml ?? '',
            templateCss: templateCss ?? null,
            templateJs: templateJs ?? null,
            storefrontApiQuery: storefrontApiQuery ?? null,
            schema: schema ?? null,
        });

        return NextResponse.json(template);
    } catch (err) {
        return handleApiError(err);
    }
}

export async function DELETE(request: NextRequest, { params }: Params) {
    try {
        const session = await getSession(request);
        if (!session.accessToken) throw createHttpError(401, 'Missing access token.');

        const { id } = await params;
        const templateId = parsePositiveInteger(id, 'template id');

        await deleteMerchantTemplate(session.storeHash, templateId, session.accessToken);
        return new NextResponse(null, { status: 204 });
    } catch (err) {
        return handleApiError(err);
    }
}
