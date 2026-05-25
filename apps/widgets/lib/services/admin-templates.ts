import prisma from '@/lib/prisma';
import { Prisma } from '@/lib/generated/prisma/client';
import type { WidgetTemplate, WidgetConfig } from '@/lib/generated/prisma/client';
import { TEMPLATE_VERSION_INCREMENT } from '@/lib/template-version';

const VERSIONED_TEMPLATE_FIELDS = [
    'name',
    'templateHtml',
    'templateCss',
    'templateJs',
    'storefrontApiQuery',
    'schema',
] as const;

type VersionedTemplateField = typeof VERSIONED_TEMPLATE_FIELDS[number];
type WidgetTemplateUpdateInput = Partial<{
    name: string;
    slug: string;
    description: string | null;
    thumbnailUrl: string | null;
    minTier: string;
    isActive: boolean;
    versionNotes: string | null;
    compatibilityLevel: string;
    templateHtml: string;
    templateCss: string | null;
    templateJs: string | null;
    storefrontApiQuery: string | null;
    schema: object | null;
}>;

// ── Template payload builder ──────────────────────────────────────────────────

/**
 * Assembles the BC widget template payload from the stored parts.
 * CSS and JS are wrapped in <style> / <script> tags and prepended/appended to the HTML body.
 */
export function buildBcTemplatePayload(t: {
    name: string;
    templateHtml: string;
    templateCss?: string | null;
    templateJs?: string | null;
    storefrontApiQuery?: string | null;
    schema?: unknown;
}): object {
    const parts: string[] = [];
    if (t.templateCss?.trim()) parts.push(`<style>\n${t.templateCss}\n</style>`);
    parts.push(t.templateHtml);
    if (t.templateJs?.trim()) parts.push(`<script>\n${t.templateJs}\n</script>`);

    return {
        name: t.name,
        template: parts.filter(Boolean).join('\n'),
        ...(t.storefrontApiQuery?.trim() ? { storefront_api_query: t.storefrontApiQuery } : {}),
        ...(t.schema ? { schema: t.schema } : {}),
    };
}

// ── Widget Templates ──────────────────────────────────────────────────────────

export async function listWidgetTemplates(): Promise<(WidgetTemplate & { configs: WidgetConfig[] })[]> {
    return prisma.widgetTemplate.findMany({
        include: { configs: true },
        orderBy: { createdAt: 'desc' },
    });
}

export async function getWidgetTemplate(id: number): Promise<WidgetTemplate | null> {
    return prisma.widgetTemplate.findUnique({ where: { id } });
}

export async function createWidgetTemplate(data: {
    name: string;
    slug: string;
    description?: string | null;
    thumbnailUrl?: string | null;
    minTier: string;
    isActive: boolean;
    versionNotes?: string | null;
    compatibilityLevel?: string;
    templateHtml: string;
    templateCss?: string | null;
    templateJs?: string | null;
    storefrontApiQuery?: string | null;
    schema?: object | null;
}): Promise<WidgetTemplate> {
    return prisma.widgetTemplate.create({
        data: {
            ...data,
            schema: data.schema ?? Prisma.DbNull,
        },
    });
}

export async function updateWidgetTemplate(
    id: number,
    data: WidgetTemplateUpdateInput,
): Promise<WidgetTemplate> {
    const { schema, ...rest } = data;
    const shouldIncrementVersion = await hasVersionedTemplateChange(id, data);

    return prisma.widgetTemplate.update({
        where: { id },
        data: {
            ...rest,
            ...(schema !== undefined ? { schema: schema ?? Prisma.DbNull } : {}),
            ...(shouldIncrementVersion ? { version: { increment: TEMPLATE_VERSION_INCREMENT } } : {}),
        },
    });
}

export async function deleteWidgetTemplate(id: number): Promise<void> {
    await prisma.widgetTemplate.delete({ where: { id } });
}

async function hasVersionedTemplateChange(id: number, data: WidgetTemplateUpdateInput) {
    const updatedVersionedFields = VERSIONED_TEMPLATE_FIELDS.filter((field) => field in data);
    if (updatedVersionedFields.length === 0) return false;

    const existing = await prisma.widgetTemplate.findUnique({
        where: { id },
        select: {
            name: true,
            templateHtml: true,
            templateCss: true,
            templateJs: true,
            storefrontApiQuery: true,
            schema: true,
        },
    });
    if (!existing) return false;

    return updatedVersionedFields.some((field) => (
        !isSameTemplateValue(existing[field], data[field])
    ));
}

function isSameTemplateValue(
    currentValue: string | Prisma.JsonValue | null,
    nextValue: WidgetTemplateUpdateInput[VersionedTemplateField],
) {
    return JSON.stringify(currentValue ?? null) === JSON.stringify(nextValue ?? null);
}

// ── Widget Configs ────────────────────────────────────────────────────────────

export async function listWidgetConfigs(widgetTemplateId: number): Promise<WidgetConfig[]> {
    return prisma.widgetConfig.findMany({
        where: { widgetTemplateId },
        orderBy: { id: 'asc' },
    });
}

export async function createWidgetConfig(data: {
    widgetTemplateId: number;
    name: string;
    description?: string | null;
    previewImageUrl?: string | null;
    configJson: object;
    styleJson?: object | null;
    isActive: boolean;
}): Promise<WidgetConfig> {
    return prisma.widgetConfig.create({
        data: {
            ...data,
            // Prisma requires DbNull (not JS null) to write a database NULL into a nullable Json column.
            styleJson: data.styleJson ?? Prisma.DbNull,
        },
    });
}

export async function updateWidgetConfig(
    id: number,
    data: Partial<{
        name: string;
        description: string | null;
        previewImageUrl: string | null;
        configJson: object;
        styleJson: object | null;
        isActive: boolean;
    }>,
): Promise<WidgetConfig> {
    const { styleJson, ...rest } = data;
    return prisma.widgetConfig.update({
        where: { id },
        data: {
            ...rest,
            ...(styleJson !== undefined ? { styleJson: styleJson ?? Prisma.DbNull } : {}),
        },
    });
}

export async function deleteWidgetConfig(id: number): Promise<void> {
    await prisma.widgetConfig.delete({ where: { id } });
}
