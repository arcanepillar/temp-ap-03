import prisma from '@/lib/prisma';
import { Prisma } from '@/lib/generated/prisma/client';
import { bigcommerceClient } from '@/lib/auth';
import { createHttpError } from '@/lib/http-core';
import type { WidgetPlacement } from '@/lib/generated/prisma/client';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CreatePlacementInput {
    channelId: number;
    pageTemplate: string;
    entityId?: string | null;
    /** URL slug for the entity — populated for content pages so the Page Builder link is correct. */
    entitySlug?: string | null;
    regionName: string;
    sortOrder?: number;
    label?: string | null;
    overrideJson?: object | null;
    /** BC placement visibility. Defaults to 'inactive' so merchants can preview before publishing. */
    status?: 'active' | 'inactive';
    // Exactly one of these must be set:
    widgetConfigId?: number | null;
    merchantWidgetTemplateId?: number | null;
}

export interface UpdatePlacementInput {
    label?: string | null;
    sortOrder?: number;
    overrideJson?: object | null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Resolves the BC widget template UUID needed to create a BC placement.
 * For admin configs, reads from StoreWidgetTemplate. For merchant templates, reads directly.
 * Throws if the BC template has not been provisioned yet (template not enabled for store).
 */
async function resolveBcTemplateUuid(
    storeHash: string,
    widgetConfigId: number | null | undefined,
    merchantWidgetTemplateId: number | null | undefined,
): Promise<string> {
    if (widgetConfigId) {
        const config = await prisma.widgetConfig.findUnique({
            where: { id: widgetConfigId },
            include: {
                template: {
                    include: { storeInstances: { where: { storeHash } } },
                },
            },
        });
        if (!config) throw createHttpError(404, 'Widget config not found.');
        const instance = config.template.storeInstances[0];
        if (!instance) throw createHttpError(409, 'Template has not been provisioned for this store. Enable it first.');
        return instance.bcTemplateUuid;
    }

    if (merchantWidgetTemplateId) {
        const mt = await prisma.merchantWidgetTemplate.findFirst({
            where: { id: merchantWidgetTemplateId, storeHash },
        });
        if (!mt) throw createHttpError(404, 'Merchant template not found.');
        return mt.bcTemplateUuid;
    }

    throw createHttpError(400, 'Either widgetConfigId or merchantWidgetTemplateId is required.');
}

// ── CRUD ──────────────────────────────────────────────────────────────────────

export async function listPlacements(
    storeHash: string,
    channelId: number,
    pageTemplate?: string,
): Promise<WidgetPlacement[]> {
    return prisma.widgetPlacement.findMany({
        where: {
            storeHash,
            channelId,
            ...(pageTemplate ? { pageTemplate } : {}),
        },
        orderBy: [{ pageTemplate: 'asc' }, { regionName: 'asc' }, { sortOrder: 'asc' }],
    });
}

export async function listAllPlacements(storeHash: string): Promise<WidgetPlacement[]> {
    return prisma.widgetPlacement.findMany({
        where: { storeHash },
        orderBy: [{ channelId: 'asc' }, { pageTemplate: 'asc' }, { regionName: 'asc' }, { sortOrder: 'asc' }],
    });
}

/**
 * Creates a placement in our DB and in the BC Widgets API.
 *
 * BC's Placements API requires a pre-existing widget instance UUID, not a template UUID.
 * The flow is two-step:
 *   1. POST /content/widgets — create a widget instance from the template; returns widget_uuid.
 *   2. POST /content/placements — link the widget instance to a page region.
 *
 * Both UUIDs are stored locally so they can be cleaned up on delete.
 * If the placements call fails, the orphaned widget instance is deleted to avoid accumulation.
 */
export async function createPlacement(
    storeHash: string,
    accessToken: string,
    input: CreatePlacementInput,
): Promise<WidgetPlacement> {
    const { channelId, pageTemplate, entityId, entitySlug, regionName, sortOrder = 0, label, overrideJson, status = 'active', widgetConfigId, merchantWidgetTemplateId } = input;

    if ((!widgetConfigId && !merchantWidgetTemplateId) || (widgetConfigId && merchantWidgetTemplateId)) {
        throw createHttpError(400, 'Exactly one of widgetConfigId or merchantWidgetTemplateId must be set.');
    }

    const bcTemplateUuid = await resolveBcTemplateUuid(storeHash, widgetConfigId, merchantWidgetTemplateId);

    const bc = bigcommerceClient(accessToken, storeHash);

    // Step 1: create a widget instance from the template.
    // BC's widget_configuration must contain the complete config — BC does not merge with template
    // defaults. We merge baseConfig (from WidgetConfig.configJson) with per-placement overrides.
    // BC also requires a name field on the widget instance.
    let baseConfigJson: Record<string, unknown> = {};
    let widgetName = label ?? 'Widget';
    if (widgetConfigId) {
        const config = await prisma.widgetConfig.findUnique({
            where: { id: widgetConfigId },
            select: { configJson: true, name: true },
        });
        if (config?.configJson && typeof config.configJson === 'object' && !Array.isArray(config.configJson)) {
            baseConfigJson = config.configJson as Record<string, unknown>;
        }
        // Use the config name as the widget name when no explicit label was provided.
        if (!label && config?.name) widgetName = config.name;
    }
    const widgetConfiguration = { ...baseConfigJson, ...(overrideJson ?? {}) };

    const widgetRes = await bc.post('/content/widgets', {
        name: widgetName,
        widget_template_uuid: bcTemplateUuid,
        widget_configuration: widgetConfiguration,
    }) as { data: { uuid: string } };
    const bcWidgetUuid = widgetRes.data.uuid;

    // Step 2: create the placement linking the widget instance to the page region.
    // On failure, clean up the widget instance so we don't accumulate orphans.
    let bcPlacementUuid: string;
    try {
        const placementRes = await bc.post('/content/placements', {
            widget_uuid: bcWidgetUuid,
            template_file: pageTemplate,
            channel_id: channelId,
            region: regionName,
            sort_order: sortOrder,
            status,
            ...(entityId ? { entity_id: entityId } : {}),
        }) as { data: { uuid: string } };
        bcPlacementUuid = placementRes.data.uuid;
    } catch (err) {
        // Best-effort cleanup of the orphaned widget instance before re-throwing.
        await bc.delete(`/content/widgets/${bcWidgetUuid}`).catch(() => {});
        throw err;
    }

    return prisma.widgetPlacement.create({
        data: {
            storeHash,
            channelId,
            pageTemplate,
            entityId: entityId ?? null,
            entitySlug: entitySlug ?? null,
            regionName,
            sortOrder,
            label: label ?? null,
            // Prisma requires DbNull (not JS null) to write a database NULL into a nullable Json column.
            overrideJson: overrideJson ?? Prisma.DbNull,
            bcWidgetUuid,
            bcPlacementUuid,
            widgetConfigId: widgetConfigId ?? null,
            merchantWidgetTemplateId: merchantWidgetTemplateId ?? null,
        },
    });
}

export async function updatePlacement(
    storeHash: string,
    placementId: number,
    input: UpdatePlacementInput,
): Promise<WidgetPlacement> {
    const placement = await prisma.widgetPlacement.findFirst({
        where: { id: placementId, storeHash },
    });
    if (!placement) throw createHttpError(404, 'Placement not found.');

    return prisma.widgetPlacement.update({
        where: { id: placementId },
        data: {
            ...(input.label !== undefined ? { label: input.label } : {}),
            ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
            ...(input.overrideJson !== undefined
                ? { overrideJson: input.overrideJson ?? Prisma.DbNull }
                : {}),
        },
    });
}

/**
 * Deletes a placement from BC and our DB.
 * BC delete is best-effort — if the placement was already removed from BC,
 * we still clean up the local row so the UI stays consistent.
 */
export async function deletePlacement(
    storeHash: string,
    placementId: number,
    accessToken: string,
): Promise<void> {
    const placement = await prisma.widgetPlacement.findFirst({
        where: { id: placementId, storeHash },
    });
    if (!placement) throw createHttpError(404, 'Placement not found.');

    const bc = bigcommerceClient(accessToken, storeHash);

    if (placement.bcPlacementUuid) {
        await bc.delete(`/content/placements/${placement.bcPlacementUuid}`).catch(() => {
            // Placement already gone from BC — proceed with local delete.
        });
    }

    // Delete the widget instance after removing the placement.
    // BC may auto-delete it when the placement is removed, so 404 is expected and safe to ignore.
    if (placement.bcWidgetUuid) {
        await bc.delete(`/content/widgets/${placement.bcWidgetUuid}`).catch(() => {});
    }

    await prisma.widgetPlacement.delete({ where: { id: placementId } });
}

/**
 * Batch-updates sortOrder for a set of placements in a single transaction.
 * Used by drag-to-reorder: the caller sends the final ordered list for a region;
 * we assign sortOrder 0, 1, 2… in that sequence.
 * All placement ids must belong to the same store — any foreign id is silently skipped.
 */
export async function reorderPlacements(
    storeHash: string,
    orderedIds: number[],
): Promise<void> {
    await prisma.$transaction(
        orderedIds.map((id, index) =>
            prisma.widgetPlacement.updateMany({
                where: { id, storeHash },
                data: { sortOrder: index },
            }),
        ),
    );
}

/**
 * Copies a placement to a different channel. Creates a new BC placement in the
 * target channel and a new DB row; does not modify the source placement.
 */
export async function copyPlacementToChannel(
    storeHash: string,
    placementId: number,
    targetChannelId: number,
    accessToken: string,
): Promise<WidgetPlacement> {
    const src = await prisma.widgetPlacement.findFirst({
        where: { id: placementId, storeHash },
    });
    if (!src) throw createHttpError(404, 'Placement not found.');

    return createPlacement(storeHash, accessToken, {
        channelId: targetChannelId,
        pageTemplate: src.pageTemplate,
        entityId: src.entityId,
        entitySlug: src.entitySlug,
        regionName: src.regionName,
        sortOrder: src.sortOrder,
        label: src.label ? `${src.label} (copy)` : null,
        overrideJson: src.overrideJson as object | null,
        widgetConfigId: src.widgetConfigId,
        merchantWidgetTemplateId: src.merchantWidgetTemplateId,
    });
}
