/**
 * Admin CRUD service for PageTemplateGroup and PageTemplateGroupItem.
 *
 * Page templates are admin-curated bundles of widget configs that Pro+ merchants
 * can install onto a BC page in one click. This service is used exclusively by
 * admin routes — merchant install logic lives in page-template-routes.ts.
 */
import prisma from '@/lib/prisma';
import { createHttpError } from '@/lib/http-core';
import type {
    PageTemplateGroup,
    PageTemplateGroupItem,
} from '@/lib/generated/prisma/client';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PageTemplateGroupCreateData {
    name: string;
    slug: string;
    description?: string | null;
    thumbnailUrl?: string | null;
    minTier?: string;
    isActive?: boolean;
}

export interface PageTemplateGroupUpdateData {
    name?: string;
    slug?: string;
    description?: string | null;
    thumbnailUrl?: string | null;
    minTier?: string;
    isActive?: boolean;
}

export interface PageTemplateGroupItemCreateData {
    widgetConfigId: number;
    regionName: string;
    sortOrder?: number;
}

// ── PageTemplateGroup CRUD ────────────────────────────────────────────────────

/**
 * Returns all page template groups with their items, ordered by creation date.
 * Admin-only — all groups are returned regardless of isActive status.
 */
export async function listPageTemplateGroups(): Promise<(PageTemplateGroup & { items: PageTemplateGroupItem[] })[]> {
    return prisma.pageTemplateGroup.findMany({
        include: { items: { orderBy: { sortOrder: 'asc' } } },
        orderBy: { createdAt: 'asc' },
    });
}

/**
 * Returns a single page template group with all items.
 * Throws 404 if not found.
 */
export async function getPageTemplateGroup(id: number): Promise<PageTemplateGroup & { items: PageTemplateGroupItem[] }> {
    const group = await prisma.pageTemplateGroup.findUnique({
        where: { id },
        include: { items: { orderBy: { sortOrder: 'asc' } } },
    });
    if (!group) throw createHttpError(404, 'Page template group not found.');
    return group;
}

/**
 * Creates a new page template group. Slug must be unique.
 */
export async function createPageTemplateGroup(data: PageTemplateGroupCreateData): Promise<PageTemplateGroup> {
    return prisma.pageTemplateGroup.create({
        data: {
            name: data.name,
            slug: data.slug,
            description: data.description ?? null,
            thumbnailUrl: data.thumbnailUrl ?? null,
            minTier: data.minTier ?? 'pro',
            isActive: data.isActive ?? true,
        },
    });
}

/**
 * Partially updates a page template group's metadata. Items are managed separately.
 * Throws 404 if the group does not exist.
 */
export async function updatePageTemplateGroup(
    id: number,
    data: PageTemplateGroupUpdateData,
): Promise<PageTemplateGroup> {
    const existing = await prisma.pageTemplateGroup.findUnique({ where: { id } });
    if (!existing) throw createHttpError(404, 'Page template group not found.');

    return prisma.pageTemplateGroup.update({ where: { id }, data });
}

/**
 * Deletes a page template group and all its items (cascade handled by DB).
 * Throws 404 if the group does not exist.
 */
export async function deletePageTemplateGroup(id: number): Promise<void> {
    const existing = await prisma.pageTemplateGroup.findUnique({ where: { id } });
    if (!existing) throw createHttpError(404, 'Page template group not found.');

    await prisma.pageTemplateGroup.delete({ where: { id } });
}

// ── PageTemplateGroupItem CRUD ────────────────────────────────────────────────

/**
 * Adds a widget config + region pair to an existing page template group.
 * Throws 404 if the group does not exist.
 */
export async function addPageTemplateGroupItem(
    pageTemplateGroupId: number,
    data: PageTemplateGroupItemCreateData,
): Promise<PageTemplateGroupItem> {
    const group = await prisma.pageTemplateGroup.findUnique({ where: { id: pageTemplateGroupId } });
    if (!group) throw createHttpError(404, 'Page template group not found.');

    return prisma.pageTemplateGroupItem.create({
        data: {
            pageTemplateGroupId,
            widgetConfigId: data.widgetConfigId,
            regionName: data.regionName,
            sortOrder: data.sortOrder ?? 0,
        },
    });
}

/**
 * Removes a single item from a page template group.
 * Throws 404 if the item does not exist.
 */
export async function removePageTemplateGroupItem(itemId: number): Promise<void> {
    const existing = await prisma.pageTemplateGroupItem.findUnique({ where: { id: itemId } });
    if (!existing) throw createHttpError(404, 'Page template group item not found.');

    await prisma.pageTemplateGroupItem.delete({ where: { id: itemId } });
}

// ── Merchant-facing list ──────────────────────────────────────────────────────

/**
 * Returns active page template groups visible to a merchant at the given plan tier.
 * Groups with a minTier above the merchant's tier are included but marked as locked,
 * so the UI can render upgrade prompts.
 */
export async function listActivePageTemplateGroups(planTier: string): Promise<
    (PageTemplateGroup & { items: PageTemplateGroupItem[]; locked: boolean })[]
> {
    const TIER_RANK: Record<string, number> = { free: 0, starter: 1, pro: 2, plus: 3 };
    const storeRank = TIER_RANK[planTier] ?? 0;

    const groups = await prisma.pageTemplateGroup.findMany({
        where: { isActive: true },
        include: { items: { orderBy: { sortOrder: 'asc' } } },
        orderBy: { createdAt: 'asc' },
    });

    return groups.map((group) => ({
        ...group,
        locked: (TIER_RANK[group.minTier] ?? 0) > storeRank,
    }));
}
