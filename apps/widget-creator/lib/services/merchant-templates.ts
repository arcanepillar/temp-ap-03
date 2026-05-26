import crypto from 'node:crypto';
import prisma from '@/lib/prisma';
import { bigcommerceClient } from '@/lib/auth';
import { createHttpError } from '@/lib/http-core';
import type { MerchantWidgetTemplate, MerchantWidgetVersion } from '@/lib/generated/prisma/client';
import { getPlanFeatures } from './plan-enforcer';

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

export type MerchantTemplateVersionSummary = Pick<
    MerchantWidgetVersion,
    'id' | 'versionNumber' | 'source' | 'name' | 'description' | 'contentHash' | 'createdAt' | 'createdByUserId'
>;

export interface MerchantTemplateExport {
    exportedAt: string;
    formatVersion: 1;
    sourceApp: 'widget-creator';
    template: CreateMerchantTemplateInput;
}

interface BCWidgetTemplateResponse {
    data?: {
        name?: string;
        schema?: object | null;
        storefront_api_query?: string | null;
        template?: string | null;
    };
}

function getBigCommerceStatus(error: unknown) {
    if (!error || typeof error !== 'object') return undefined;

    const candidate = error as {
        response?: { status?: unknown };
        status?: unknown;
        statusCode?: unknown;
    };
    const status = candidate.response?.status ?? candidate.status ?? candidate.statusCode;

    return typeof status === 'number' ? status : undefined;
}

async function archiveMerchantTemplate(id: number) {
    await prisma.merchantWidgetTemplate.update({
        where: { id },
        data: {
            archivedAt: new Date(),
            isActive: false,
        },
    });
}

async function archiveStaleMerchantTemplate(id: number, error: unknown): Promise<never> {
    if (getBigCommerceStatus(error) !== 404) {
        throw error;
    }

    await archiveMerchantTemplate(id);
    throw createHttpError(404, 'Merchant widget no longer exists in BigCommerce. It has been archived locally.');
}

const contentHash = (input: CreateMerchantTemplateInput) =>
    crypto
        .createHash('sha256')
        .update(JSON.stringify({
            name: input.name,
            description: input.description ?? null,
            schema: input.schema ?? null,
            storefrontApiQuery: input.storefrontApiQuery ?? null,
            templateCss: input.templateCss ?? null,
            templateHtml: input.templateHtml,
            templateJs: input.templateJs ?? null,
        }))
        .digest('hex');

async function enforceTemplateLimit(storeHash: string, tier: string) {
    const { maxPublishedTemplates } = getPlanFeatures(tier);
    const count = await prisma.merchantWidgetTemplate.count({
        where: { storeHash, archivedAt: null, isActive: true },
    });

    if (count >= maxPublishedTemplates) {
        throw createHttpError(
            403,
            `Your plan allows ${maxPublishedTemplates} published widget template${maxPublishedTemplates === 1 ? '' : 's'}. Upgrade to create more.`,
        );
    }
}

function enforceRollbackAccess(tier: string) {
    const { rollback, versionHistoryLimit } = getPlanFeatures(tier);
    if (!rollback || versionHistoryLimit <= 0) {
        throw createHttpError(403, 'Version history and rollback are not available on your plan.');
    }
}

function enforceImportExportAccess(tier: string) {
    const { importExport } = getPlanFeatures(tier);
    if (!importExport) {
        throw createHttpError(403, 'Import and export are available on Pro and Plus plans.');
    }
}

async function recordVersionSnapshot({
    createdByUserId,
    input,
    source,
    storeHash,
    templateId,
    tier,
}: {
    createdByUserId?: number;
    input: CreateMerchantTemplateInput;
    source: 'publish' | 'rollback';
    storeHash: string;
    templateId: number;
    tier: string;
}) {
    const { versionHistoryLimit } = getPlanFeatures(tier);
    if (versionHistoryLimit <= 0) return null;

    const latest = await prisma.merchantWidgetVersion.findFirst({
        where: { merchantWidgetTemplateId: templateId },
        orderBy: { versionNumber: 'desc' },
        select: { versionNumber: true },
    });
    const versionNumber = (latest?.versionNumber ?? 0) + 1;
    const hash = contentHash(input);

    const version = await prisma.merchantWidgetVersion.create({
        data: {
            contentHash: hash,
            createdByUserId: createdByUserId ?? null,
            description: input.description ?? null,
            merchantWidgetTemplateId: templateId,
            name: input.name,
            schema: input.schema ?? undefined,
            source,
            storefrontApiQuery: input.storefrontApiQuery ?? null,
            storeHash,
            templateCss: input.templateCss ?? null,
            templateHtml: input.templateHtml,
            templateJs: input.templateJs ?? null,
            versionNumber,
        },
    });

    const versionsToPrune = await prisma.merchantWidgetVersion.findMany({
        where: { merchantWidgetTemplateId: templateId },
        orderBy: { versionNumber: 'desc' },
        skip: versionHistoryLimit,
        select: { id: true },
    });

    if (versionsToPrune.length > 0) {
        await prisma.merchantWidgetVersion.deleteMany({
            where: { id: { in: versionsToPrune.map((item) => item.id) } },
        });
    }

    await prisma.merchantWidgetTemplate.update({
        where: { id: templateId },
        data: {
            lastKnownHash: hash,
            lastKnownVersion: versionNumber,
            lastSyncedAt: new Date(),
        },
    });

    return version;
}

const STYLE_BLOCK_RE = /^<style>\n([\s\S]*?)\n<\/style>\n?/;
const SCRIPT_BLOCK_RE = /\n?<script>\n([\s\S]*?)\n<\/script>$/;

/** Assembles the BigCommerce widget template payload from editor fields. */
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

const snapshotToInput = (version: MerchantWidgetVersion): CreateMerchantTemplateInput => ({
    description: version.description,
    name: version.name,
    schema: version.schema && typeof version.schema === 'object' && !Array.isArray(version.schema)
        ? version.schema as object
        : Array.isArray(version.schema)
            ? version.schema as unknown as object
            : null,
    storefrontApiQuery: version.storefrontApiQuery,
    templateCss: version.templateCss,
    templateHtml: version.templateHtml,
    templateJs: version.templateJs,
});

/**
 * Lists all merchant-uploaded templates for a store. Content never leaves BC —
 * only metadata + UUID is stored here.
 */
export async function listMerchantTemplates(
    storeHash: string,
    channelId?: number,
): Promise<MerchantTemplateSummary[]> {
    const templates = await prisma.merchantWidgetTemplate.findMany({
        where: { storeHash, archivedAt: null, isActive: true },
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
    tier = 'free',
    createdByUserId?: number,
): Promise<MerchantWidgetTemplate> {
    await enforceTemplateLimit(storeHash, tier);

    const bc = bigcommerceClient(accessToken, storeHash);

    const bcRes = await bc.post('/content/widget-templates', buildPayload(input)) as {
        data: { uuid: string };
    };

    const bcTemplateUuid = bcRes.data.uuid;

    const template = await prisma.merchantWidgetTemplate.create({
        data: {
            storeHash,
            bcTemplateUuid,
            name: input.name,
            description: input.description ?? null,
            lastSyncedAt: new Date(),
        },
    });

    await recordVersionSnapshot({
        createdByUserId,
        input,
        source: 'publish',
        storeHash,
        templateId: template.id,
        tier,
    });

    return prisma.merchantWidgetTemplate.findUniqueOrThrow({ where: { id: template.id } });
}

export async function getMerchantTemplateForEdit(
    storeHash: string,
    id: number,
    accessToken: string,
    channelId?: number,
): Promise<MerchantTemplateForEdit> {
    const mt = await prisma.merchantWidgetTemplate.findFirst({
        where: { id, storeHash, archivedAt: null, isActive: true },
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
    const response = await bc.get(`/content/widget-templates/${mt.bcTemplateUuid}`)
        .catch((error: unknown) => archiveStaleMerchantTemplate(mt.id, error)) as BCWidgetTemplateResponse;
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

export async function listMerchantTemplateVersions(
    storeHash: string,
    id: number,
    tier = 'free',
): Promise<MerchantTemplateVersionSummary[]> {
    enforceRollbackAccess(tier);

    const mt = await prisma.merchantWidgetTemplate.findFirst({
        where: { id, storeHash, archivedAt: null, isActive: true },
        select: { id: true },
    });
    if (!mt) throw createHttpError(404, 'Merchant template not found.');

    return prisma.merchantWidgetVersion.findMany({
        where: { merchantWidgetTemplateId: id, storeHash },
        orderBy: { versionNumber: 'desc' },
        select: {
            contentHash: true,
            createdAt: true,
            createdByUserId: true,
            description: true,
            id: true,
            name: true,
            source: true,
            versionNumber: true,
        },
    });
}

export async function rollbackMerchantTemplate(
    storeHash: string,
    id: number,
    versionId: number,
    accessToken: string,
    tier = 'free',
    createdByUserId?: number,
): Promise<MerchantWidgetTemplate> {
    enforceRollbackAccess(tier);

    const mt = await prisma.merchantWidgetTemplate.findFirst({
        where: { id, storeHash, archivedAt: null, isActive: true },
    });
    if (!mt) throw createHttpError(404, 'Merchant template not found.');

    const version = await prisma.merchantWidgetVersion.findFirst({
        where: {
            id: versionId,
            merchantWidgetTemplateId: id,
            storeHash,
        },
    });
    if (!version) throw createHttpError(404, 'Template version not found.');

    const input = snapshotToInput(version);
    const bc = bigcommerceClient(accessToken, storeHash);
    await bc.put(`/content/widget-templates/${mt.bcTemplateUuid}`, {
        ...buildPayload(input),
        create_new_version: true,
    }).catch((error: unknown) => archiveStaleMerchantTemplate(mt.id, error));

    const template = await prisma.merchantWidgetTemplate.update({
        where: { id },
        data: {
            description: input.description ?? null,
            lastSyncedAt: new Date(),
            name: input.name,
        },
    });

    await recordVersionSnapshot({
        createdByUserId,
        input,
        source: 'rollback',
        storeHash,
        templateId: id,
        tier,
    });

    return prisma.merchantWidgetTemplate.findUniqueOrThrow({ where: { id: template.id } });
}

export async function exportMerchantTemplate(
    storeHash: string,
    id: number,
    accessToken: string,
    tier = 'free',
): Promise<MerchantTemplateExport> {
    enforceImportExportAccess(tier);

    const template = await getMerchantTemplateForEdit(storeHash, id, accessToken);

    return {
        exportedAt: new Date().toISOString(),
        formatVersion: 1,
        sourceApp: 'widget-creator',
        template: {
            description: template.description,
            name: template.name,
            schema: template.schema,
            storefrontApiQuery: template.storefrontApiQuery,
            templateCss: template.templateCss,
            templateHtml: template.templateHtml,
            templateJs: template.templateJs,
        },
    };
}

export async function importMerchantTemplate(
    storeHash: string,
    accessToken: string,
    exportedTemplate: MerchantTemplateExport,
    tier = 'free',
    createdByUserId?: number,
): Promise<MerchantWidgetTemplate> {
    enforceImportExportAccess(tier);

    if (
        exportedTemplate.formatVersion !== 1
        || exportedTemplate.sourceApp !== 'widget-creator'
        || !exportedTemplate.template
        || typeof exportedTemplate.template.name !== 'string'
        || !exportedTemplate.template.name.trim()
        || typeof exportedTemplate.template.templateHtml !== 'string'
        || !exportedTemplate.template.templateHtml.trim()
    ) {
        throw createHttpError(400, 'Invalid widget export file.');
    }

    return createMerchantTemplate(
        storeHash,
        accessToken,
        exportedTemplate.template,
        tier,
        createdByUserId,
    );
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
    tier = 'free',
    createdByUserId?: number,
): Promise<MerchantWidgetTemplate> {
    const mt = await prisma.merchantWidgetTemplate.findFirst({
        where: { id, storeHash, archivedAt: null, isActive: true },
    });
    if (!mt) throw createHttpError(404, 'Merchant template not found.');

    const bc = bigcommerceClient(accessToken, storeHash);
    await bc.put(`/content/widget-templates/${mt.bcTemplateUuid}`, {
        ...buildPayload(input),
        create_new_version: true,
    }).catch((error: unknown) => archiveStaleMerchantTemplate(mt.id, error));

    const template = await prisma.merchantWidgetTemplate.update({
        where: { id },
        data: {
            name: input.name,
            description: input.description ?? null,
            lastSyncedAt: new Date(),
        },
    });

    await recordVersionSnapshot({
        createdByUserId,
        input,
        source: 'publish',
        storeHash,
        templateId: id,
        tier,
    });

    return prisma.merchantWidgetTemplate.findUniqueOrThrow({ where: { id: template.id } });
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
    await bc.delete(`/content/widget-templates/${mt.bcTemplateUuid}`).catch((error: unknown) => {
        if (getBigCommerceStatus(error) !== 404) {
            throw error;
        }
        // Already removed from BC — proceed with local cleanup.
    });

    await archiveMerchantTemplate(id);
}
