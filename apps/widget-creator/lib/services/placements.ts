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
    regionName: string;
    sortOrder?: number;
    label?: string | null;
    overrideJson?: object | null;
    merchantWidgetTemplateId: number;
}

export interface UpdatePlacementInput {
    label?: string | null;
    sortOrder?: number;
    overrideJson?: object | null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

async function resolveBcTemplateUuid(storeHash: string, merchantWidgetTemplateId: number): Promise<string> {
    const mt = await prisma.merchantWidgetTemplate.findFirst({
        where: { id: merchantWidgetTemplateId, storeHash, archivedAt: null },
    });
    if (!mt) throw createHttpError(404, 'Merchant template not found.');
    return mt.bcTemplateUuid;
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
 * BC placement UUID is stored after successful BC call. If the BC call fails
 * the DB row is rolled back so the two systems stay in sync.
 */
export async function createPlacement(
    storeHash: string,
    accessToken: string,
    input: CreatePlacementInput,
): Promise<WidgetPlacement> {
    const { channelId, pageTemplate, entityId, regionName, sortOrder = 0, label, overrideJson, merchantWidgetTemplateId } = input;

    if (!merchantWidgetTemplateId) {
        throw createHttpError(400, 'merchantWidgetTemplateId is required.');
    }

    const bcTemplateUuid = await resolveBcTemplateUuid(storeHash, merchantWidgetTemplateId);

    // Create the BC widget placement first so we can store the returned UUID.
    const bc = bigcommerceClient(accessToken, storeHash);
    const bcRes = await bc.post('/content/placements', {
        template_file: pageTemplate,
        channel_id: channelId,
        region: regionName,
        sort_order: sortOrder,
        ...(entityId ? { entity_id: entityId } : {}),
        widget: { widget_template: { uuid: bcTemplateUuid } },
    }) as { data: { uuid: string } };

    return prisma.widgetPlacement.create({
        data: {
            storeHash,
            channelId,
            pageTemplate,
            entityId: entityId ?? null,
            regionName,
            sortOrder,
            label: label ?? null,
            // Prisma requires DbNull (not JS null) to write a database NULL into a nullable Json column.
            overrideJson: overrideJson ?? Prisma.DbNull,
            bcPlacementUuid: bcRes.data.uuid,
            merchantWidgetTemplateId,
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

    if (placement.bcPlacementUuid) {
        const bc = bigcommerceClient(accessToken, storeHash);
        await bc.delete(`/content/placements/${placement.bcPlacementUuid}`).catch(() => {
            // Placement already gone from BC — proceed with local delete.
        });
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
        regionName: src.regionName,
        sortOrder: src.sortOrder,
        label: src.label ? `${src.label} (copy)` : null,
        overrideJson: src.overrideJson as object | null,
        merchantWidgetTemplateId: src.merchantWidgetTemplateId,
    });
}
