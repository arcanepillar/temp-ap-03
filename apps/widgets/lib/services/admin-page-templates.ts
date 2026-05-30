/**
 * Admin CRUD service for PageTemplate and PageTemplateDependency.
 *
 * Page templates are admin-curated full-page widget snapshots that Pro+ merchants
 * apply to a BC page in one click. The templateBody is a widget children array
 * that gets wrapped into the merchant's chosen non-global region at apply time.
 * UUID replacement is handled here via replaceWidgetUuids before the BC API call.
 */
import prisma from '@/lib/prisma';
import { createHttpError } from '@/lib/http-core';
import type { PageTemplate, PageTemplateDependency } from '@/lib/generated/prisma/client';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PageTemplateDependencyWithTemplate extends PageTemplateDependency {
    widgetTemplate: { id: number; name: string };
}

export interface PageTemplateWithDependencies extends PageTemplate {
    dependencies: PageTemplateDependencyWithTemplate[];
}

export interface PageTemplateCreateData {
    name: string;
    slug: string;
    description?: string | null;
    thumbnailUrl?: string | null;
    templateBody: object;
    isActive?: boolean;
}

export interface PageTemplateUpdateData {
    name?: string;
    slug?: string;
    description?: string | null;
    thumbnailUrl?: string | null;
    templateBody?: object;
    isActive?: boolean;
}

export interface DependencyCreateData {
    widgetTemplateId: number;
    placeholderUuid?: string | null;
}

// ── Tier rank helper ──────────────────────────────────────────────────────────

const TIER_RANK: Record<string, number> = { free: 0, starter: 1, pro: 2, plus: 3 };

// ── Admin CRUD ────────────────────────────────────────────────────────────────

/**
 * Returns all page templates with dependencies, ordered by creation date.
 * Admin-only — includes inactive templates.
 */
export async function listPageTemplates(): Promise<PageTemplateWithDependencies[]> {
    return prisma.pageTemplate.findMany({
        include: {
            dependencies: {
                include: { widgetTemplate: { select: { id: true, name: true } } },
            },
        },
        orderBy: { createdAt: 'asc' },
    });
}

/**
 * Returns a single page template with full dependency data.
 * Throws 404 if not found.
 */
export async function getPageTemplate(id: number): Promise<PageTemplateWithDependencies> {
    const template = await prisma.pageTemplate.findUnique({
        where: { id },
        include: {
            dependencies: {
                include: { widgetTemplate: { select: { id: true, name: true } } },
            },
        },
    });
    if (!template) throw createHttpError(404, 'Page template not found.');
    return template;
}

/**
 * Creates a new page template. Slug must be unique across all templates.
 */
export async function createPageTemplate(data: PageTemplateCreateData): Promise<PageTemplateWithDependencies> {
    return prisma.pageTemplate.create({
        data: {
            name: data.name,
            slug: data.slug,
            description: data.description ?? null,
            thumbnailUrl: data.thumbnailUrl ?? null,
            templateBody: data.templateBody,
            isActive: data.isActive ?? true,
        },
        include: {
            dependencies: {
                include: { widgetTemplate: { select: { id: true, name: true } } },
            },
        },
    });
}

/**
 * Partially updates a page template's metadata.
 * Dependencies are managed via addDependency / removeDependency — not here.
 * Throws 404 if the template does not exist.
 */
export async function updatePageTemplate(
    id: number,
    data: PageTemplateUpdateData,
): Promise<PageTemplateWithDependencies> {
    const existing = await prisma.pageTemplate.findUnique({ where: { id } });
    if (!existing) throw createHttpError(404, 'Page template not found.');

    return prisma.pageTemplate.update({
        where: { id },
        data,
        include: {
            dependencies: {
                include: { widgetTemplate: { select: { id: true, name: true } } },
            },
        },
    });
}

/**
 * Deletes a page template and all its dependencies (cascade via DB).
 * Throws 404 if the template does not exist.
 */
export async function deletePageTemplate(id: number): Promise<void> {
    const existing = await prisma.pageTemplate.findUnique({ where: { id } });
    if (!existing) throw createHttpError(404, 'Page template not found.');
    await prisma.pageTemplate.delete({ where: { id } });
}

// ── Dependency management ─────────────────────────────────────────────────────

/**
 * Adds a widget template dependency to a page template.
 * The placeholderUuid is the UUID used in templateBody for this widget template's
 * widgets — required for UUID replacement at apply time.
 * Throws 404 if the page template or widget template does not exist.
 * Throws 409 if the dependency already exists.
 */
export async function addDependency(
    pageTemplateId: number,
    data: DependencyCreateData,
): Promise<PageTemplateDependencyWithTemplate> {
    const [template, widgetTemplate] = await Promise.all([
        prisma.pageTemplate.findUnique({ where: { id: pageTemplateId } }),
        prisma.widgetTemplate.findUnique({ where: { id: data.widgetTemplateId } }),
    ]);
    if (!template) throw createHttpError(404, 'Page template not found.');
    if (!widgetTemplate) throw createHttpError(404, 'Widget template not found.');

    const existing = await prisma.pageTemplateDependency.findUnique({
        where: { pageTemplateId_widgetTemplateId: { pageTemplateId, widgetTemplateId: data.widgetTemplateId } },
    });
    if (existing) throw createHttpError(409, 'This widget template dependency already exists.');

    return prisma.pageTemplateDependency.create({
        data: {
            pageTemplateId,
            widgetTemplateId: data.widgetTemplateId,
            placeholderUuid: data.placeholderUuid ?? null,
        },
        include: { widgetTemplate: { select: { id: true, name: true } } },
    });
}

/**
 * Updates an existing dependency's placeholderUuid.
 * Throws 404 if the dependency does not exist.
 */
export async function updateDependency(
    dependencyId: number,
    placeholderUuid: string | null,
): Promise<PageTemplateDependencyWithTemplate> {
    const existing = await prisma.pageTemplateDependency.findUnique({ where: { id: dependencyId } });
    if (!existing) throw createHttpError(404, 'Dependency not found.');

    return prisma.pageTemplateDependency.update({
        where: { id: dependencyId },
        data: { placeholderUuid },
        include: { widgetTemplate: { select: { id: true, name: true } } },
    });
}

/**
 * Removes a single dependency from a page template.
 * Throws 404 if the dependency does not exist.
 */
export async function removeDependency(dependencyId: number): Promise<void> {
    const existing = await prisma.pageTemplateDependency.findUnique({ where: { id: dependencyId } });
    if (!existing) throw createHttpError(404, 'Dependency not found.');
    await prisma.pageTemplateDependency.delete({ where: { id: dependencyId } });
}

// ── Merchant-facing list ──────────────────────────────────────────────────────

/**
 * Returns active page templates visible to a merchant at the given plan tier.
 * All page templates require Pro+ — templates are locked for free/starter merchants
 * and shown with a `locked: true` flag so the UI can render upgrade prompts.
 *
 * Each dependency is annotated with an `enabled` boolean reflecting whether the
 * merchant has the underlying widget template enabled for their active channel.
 */
export async function listActivePageTemplates(
    planTier: string,
    storeHash: string,
    channelId: number,
): Promise<(PageTemplateWithDependencies & { locked: boolean })[]> {
    const storeRank = TIER_RANK[planTier] ?? 0;
    const proRank = TIER_RANK['pro'] ?? 2;
    const isLocked = storeRank < proRank;

    const templates = await prisma.pageTemplate.findMany({
        where: { isActive: true },
        include: {
            dependencies: {
                include: { widgetTemplate: { select: { id: true, name: true } } },
            },
        },
        orderBy: { createdAt: 'asc' },
    });

    if (templates.length === 0) return [];

    // Fetch which widget templates are enabled for this store+channel in one query.
    const allWidgetTemplateIds = [
        ...new Set(templates.flatMap((t) => t.dependencies.map((d) => d.widgetTemplateId))),
    ];

    const enabledChannelTemplates = allWidgetTemplateIds.length > 0
        ? await prisma.channelTemplate.findMany({
            where: { storeHash, channelId, widgetTemplateId: { in: allWidgetTemplateIds }, enabled: true },
            select: { widgetTemplateId: true },
        })
        : [];

    const enabledSet = new Set(enabledChannelTemplates.map((ct) => ct.widgetTemplateId));

    return templates.map((template) => ({
        ...template,
        locked: isLocked,
        dependencies: template.dependencies.map((dep) => ({
            ...dep,
            widgetTemplate: dep.widgetTemplate,
            enabled: enabledSet.has(dep.widgetTemplateId),
        })),
    }));
}

// ── UUID replacement ──────────────────────────────────────────────────────────

/**
 * Replaces placeholder widget template UUIDs in a templateBody with the
 * store-specific bcTemplateUuid values provisioned in StoreWidgetTemplate.
 *
 * Works by serializing the body to JSON and doing string replacement — safe
 * because UUIDs are globally unique and won't appear as false positives.
 */
export function replaceWidgetUuids(
    templateBody: object,
    replacements: Array<{ from: string; to: string }>,
): object {
    let json = JSON.stringify(templateBody);
    for (const { from, to } of replacements) {
        // Skip if the placeholder is empty — admin may not have set it for this dep.
        if (from) {
            json = json.replaceAll(from, to);
        }
    }
    return JSON.parse(json) as object;
}
