import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { createHttpError, handleApiError, parsePositiveInteger } from '@/lib/http';
import { canPerformAction } from '@/lib/services/plan-enforcer';
import { getOrCreatePlan } from '@/lib/db';
import { listMerchantTemplates, createMerchantTemplate } from '@/lib/services/merchant-templates';
import { validateTemplateAuthoringInput } from '@/lib/template-authoring';

export async function GET(request: NextRequest) {
    try {
        const session = await getSession(request);
        const channelIdParam = request.nextUrl.searchParams.get('channel_id');
        const channelId = channelIdParam
            ? parsePositiveInteger(channelIdParam, 'channel_id')
            : undefined;
        const templates = await listMerchantTemplates(session.storeHash, channelId);
        return NextResponse.json(templates);
    } catch (err) {
        return handleApiError(err);
    }
}

export async function POST(request: NextRequest) {
    try {
        const session = await getSession(request);
        if (!session.accessToken) throw createHttpError(401, 'Missing access token.');

        const plan = await getOrCreatePlan(session.storeHash);
        if (!canPerformAction(plan.tier, 'merchantTemplates')) {
            throw createHttpError(403, 'Merchant templates require a Plus plan or higher.');
        }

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

        const template = await createMerchantTemplate(session.storeHash, session.accessToken, {
            name,
            description: description ?? null,
            templateHtml: templateHtml ?? '',
            templateCss: templateCss ?? null,
            templateJs: templateJs ?? null,
            storefrontApiQuery: storefrontApiQuery ?? null,
            schema: schema ?? null,
        });

        return NextResponse.json(template, { status: 201 });
    } catch (err) {
        return handleApiError(err);
    }
}
