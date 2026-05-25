import prisma from '@/lib/prisma';
import { bigcommerceClient } from '@/lib/auth';
import { createHttpError } from '@/lib/http-core';
import type { MerchantWidgetTemplate } from '@/lib/generated/prisma/client';

export interface CreateMerchantTemplateInput {
    name: string;
    description?: string | null;
    templateHtml: string;
    templateCss?: string | null;
    templateJs?: string | null;
    storefrontApiQuery?: string | null;
    schema?: object | null;
}

export type UpdateMerchantTemplateInput = CreateMerchantTemplateInput;

export type MerchantTemplateSummary = MerchantWidgetTemplate & {
    placementCount: number;
};

export type MerchantTemplateForEdit = MerchantTemplateSummary & {
    templateHtml: string;
    templateCss: string | null;
    templateJs: string | null;
    storefrontApiQuery: string | null;
    schema: object | null;
};

interface BCWidgetTemplateResponse {
    data?: {
        name?: string;
        schema?: object | null;
        storefront_api_query?: string | null;
        template?: string | null;
    };
}

const STYLE_BLOCK_RE = /^<style>\n([\s\S]*?)\n<\/style>\n?/;
const SCRIPT_BLOCK_RE = /\n?<script>\n([\s\S]*?)\n<\/script>$/;

/**
 * Assembles the BC widget template payload from the stored parts.
 * Mirrors buildBcTemplatePayload in admin-templates — kept local so the
 * merchant service has no dependency on the admin service.
 */
function buildPayload(input: CreateMerchantTemplateInput): object {
    const parts: string[] = [];
    if (input.templateCss?.trim()) parts.push(`<style>\n${input.templateCss}\n</style>`);
    parts.push(input.templateHtml);
    if (input.templateJs?.trim()) parts.push(`<script>\n${input.templateJs}\n</script>`);

    return {
        name: input.name,
        template: parts.filter(Boolean).join('\n'),
        ...(input.storefrontApiQuery?.trim() ? { storefront_api_query: input.storefrontApiQuery } : {}),
        ...(input.schema ? { schema: input.schema } : {}),
    };
}

function splitTemplateParts(template: string): Pick<
    MerchantTemplateForEdit,
    'templateHtml' | 'templateCss' | 'templateJs'
> {
    let remaining = template;
    let templateCss: string | null = null;
    let templateJs: string | null = null;

    const styleMatch = remaining.match(STYLE_BLOCK_RE);
    if (styleMatch) {
        templateCss = styleMatch[1];
        remaining = remaining.slice(styleMatch[0].length);
    }

    const scriptMatch = remaining.match(SCRIPT_BLOCK_RE);
    if (scriptMatch) {
        templateJs = scriptMatch[1];
        remaining = remaining.slice(0, scriptMatch.index);
    }

    return {
        templateHtml: remaining.trim(),
        templateCss,
        templateJs,
    };
}

/**
 * Lists all merchant-uploaded templates for a store. Content never leaves BC —
 * only metadata + UUID is stored here.
 */
export async function listMerchantTemplates(
    storeHash: string,
    channelId?: number,
): Promise<MerchantTemplateSummary[]> {
    const templates = await prisma.merchantWidgetTemplate.findMany({
        where: { storeHash, isActive: true },
        include: {
            _count: {
                select: {
                    placements: channelId ? { where: { channelId } } : true,
                },
            },
        },
        orderBy: { createdAt: 'desc' },
    });

    return templates.map((template) => {
        const { _count, ...rest } = template;
        return {
            ...rest,
            placementCount: _count?.placements ?? 0,
        };
    });
}

/**
 * Uploads a widget template to the merchant's BC store, then stores only the
 * returned UUID + display metadata. The Handlebars payload is never written to our DB.
 */
export async function createMerchantTemplate(
    storeHash: string,
    accessToken: string,
    input: CreateMerchantTemplateInput,
): Promise<MerchantWidgetTemplate> {
    const bc = bigcommerceClient(accessToken, storeHash);

    const bcRes = await bc.post('/content/widget-templates', buildPayload(input)) as {
        data: { uuid: string };
    };

    const bcTemplateUuid = bcRes.data.uuid;

    // Store only the UUID and display metadata — never the payload.
    return prisma.merchantWidgetTemplate.create({
        data: {
            storeHash,
            bcTemplateUuid,
            name: input.name,
            description: input.description ?? null,
        },
    });
}

export async function getMerchantTemplateForEdit(
    storeHash: string,
    id: number,
    accessToken: string,
    channelId?: number,
): Promise<MerchantTemplateForEdit> {
    const mt = await prisma.merchantWidgetTemplate.findFirst({
        where: { id, storeHash, isActive: true },
        include: {
            _count: {
                select: {
                    placements: channelId ? { where: { channelId } } : true,
                },
            },
        },
    });
    if (!mt) throw createHttpError(404, 'Merchant template not found.');

    const bc = bigcommerceClient(accessToken, storeHash);
    const response = await bc.get(`/content/widget-templates/${mt.bcTemplateUuid}`) as BCWidgetTemplateResponse;
    const data = response.data ?? {};
    const parts = splitTemplateParts(data.template ?? '');

    const { _count, ...template } = mt;
    return {
        ...template,
        name: data.name ?? template.name,
        placementCount: _count?.placements ?? 0,
        storefrontApiQuery: data.storefront_api_query ?? null,
        schema: data.schema ?? null,
        ...parts,
    };
}

/**
 * Updates the BC widget template in-place by creating a new current version, then
 * refreshes local display metadata. Existing placed widgets keep their saved version.
 */
export async function updateMerchantTemplate(
    storeHash: string,
    id: number,
    accessToken: string,
    input: UpdateMerchantTemplateInput,
): Promise<MerchantWidgetTemplate> {
    const mt = await prisma.merchantWidgetTemplate.findFirst({
        where: { id, storeHash, isActive: true },
    });
    if (!mt) throw createHttpError(404, 'Merchant template not found.');

    const bc = bigcommerceClient(accessToken, storeHash);
    await bc.put(`/content/widget-templates/${mt.bcTemplateUuid}`, {
        ...buildPayload(input),
        create_new_version: true,
    });

    return prisma.merchantWidgetTemplate.update({
        where: { id },
        data: {
            name: input.name,
            description: input.description ?? null,
        },
    });
}

/**
 * Soft-deletes the template from our DB and removes it from BC.
 * BC delete is best-effort: if it's already gone from BC we still clean up locally.
 * Placements that referenced this template are not touched — their `merchantWidgetTemplateId`
 * becomes null (SetNull) so existing BC placements keep working via their own `bcPlacementUuid`.
 */
export async function deleteMerchantTemplate(
    storeHash: string,
    id: number,
    accessToken: string,
): Promise<void> {
    const mt = await prisma.merchantWidgetTemplate.findFirst({
        where: { id, storeHash },
    });
    if (!mt) throw createHttpError(404, 'Merchant template not found.');

    const bc = bigcommerceClient(accessToken, storeHash);
    await bc.delete(`/content/widget-templates/${mt.bcTemplateUuid}`).catch(() => {
        // Already removed from BC — proceed with local cleanup.
    });

    await prisma.merchantWidgetTemplate.delete({ where: { id } });
}
