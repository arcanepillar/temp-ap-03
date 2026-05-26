import type {
    DraftDropzone,
    DraftLayout,
    DraftRegion,
    DraftRegionItem,
    DraftWidget,
    LayoutNode,
    Region,
    WidgetNode,
} from '@/types';
import { genDraftId, isDraftLayout, isDraftWidget } from '@/types';
import { normalizeContentNode } from './duplication';

type DraftMeta = {
    draftId?: string;
    isNew?: boolean;
    sourceRegionName?: string;
    stagingId?: string;
};

type DraftLocation =
    | {
        kind: 'region-widget';
        item: DraftWidget;
        regionName: string;
        index: number;
    }
    | {
        kind: 'region-layout';
        item: DraftLayout;
        regionName: string;
        index: number;
    }
    | {
        kind: 'layout-widget';
        item: DraftWidget;
        regionName: string;
        layoutDraftId: string;
        dropzoneId: string;
        index: number;
    };

/**
 * Draft conversion helpers for the Pro destination editor. The draft model keeps
 * source linkage (`stagingId`) separate from publishable content so the UI can reorder,
 * duplicate, and remove items without mutating the original BC snapshot shape.
 */
function cloneConfiguration<T extends Record<string, unknown> | undefined>(value: T) {
    return value ? { ...value } : {};
}

// ── Column width helpers (12-unit grid) ───────────────────────────────────────

/** Builds equal column widths on a 12-unit grid for a given column count. */
function equalColumnWidths(count: number): number[] {
    const base = Math.floor(12 / count);
    const remainder = 12 - base * count;
    return Array.from({ length: count }, (_, i) => base + (i < remainder ? 1 : 0));
}

/**
 * Rounds a fractional 12-unit array to integers that sum exactly to 12.
 * Distributes rounding error into the first column.
 */
function normalizeToTwelve(raw: number[]): number[] {
    const rounded = raw.map(Math.round);
    const diff = 12 - rounded.reduce((sum, n) => sum + n, 0);
    rounded[0] = Math.max(1, (rounded[0] ?? 0) + diff);
    return rounded.map((n) => Math.max(1, n));
}

/**
 * Converts BigCommerce `columnWeights` (percent strings or fractions) into the
 * 12-unit grid used by the editor. Falls back to equal widths on any mismatch.
 */
export function extractColumnWidths(configuration: Record<string, unknown>, count: number): number[] {
    const weights = configuration.columnWeights;
    if (Array.isArray(weights) && weights.length === count) {
        if (weights.every((w) => typeof w === 'string' && String(w).endsWith('%'))) {
            const percents = weights.map((w) => parseFloat(String(w)));
            const total = percents.reduce((s, p) => s + p, 0);
            if (total > 0) return normalizeToTwelve(percents.map((p) => (p / total) * 12));
        }
        if (weights.every((w) => typeof w === 'number')) {
            const nums = weights as number[];
            const total = nums.reduce((s, n) => s + n, 0);
            if (total > 0) return normalizeToTwelve(nums.map((n) => (n / total) * 12));
        }
    }
    return equalColumnWidths(count);
}

/**
 * Converts 12-unit grid widths back to BigCommerce percent-string `columnWeights`.
 */
export function columnWidthsToWeights(widths: number[]): string[] {
    return widths.map((w) => `${((w / 12) * 100).toFixed(6)}%`);
}

/**
 * Source items need stable ids before they are inserted into the draft so checkbox
 * state and drag handles keep pointing at the same logical source entity.
 */
export function buildSourceStagingId(
    regionName: string,
    childIdx: number,
    dropzoneIdx?: number,
    widgetIdx?: number,
) {
    if (dropzoneIdx !== undefined && widgetIdx !== undefined) {
        return `${regionName}::${childIdx}::dz${dropzoneIdx}::w${widgetIdx}`;
    }

    return `${regionName}::${childIdx}`;
}

function createDraftWidget(widget: WidgetNode, meta: DraftMeta = {}): DraftWidget {
    const normalized = normalizeContentNode(widget) as WidgetNode;
    return {
        kind: 'widget',
        draftId: meta.draftId ?? genDraftId(),
        isNew: meta.isNew ?? false,
        sourceRegionName: meta.sourceRegionName,
        stagingId: meta.stagingId,
        widget: normalized,
    };
}

/**
 * Layout drafts deep-clone dropzones/widgets so drag-and-drop and column edits never
 * mutate the normalized snapshot object returned by SWR. Column widths are extracted
 * from the source layout's configuration so the destination mirrors the source proportions.
 */
export function createDraftLayout(layout: LayoutNode, meta: DraftMeta = {}): DraftLayout {
    const normalized = normalizeContentNode(layout) as LayoutNode;
    const config = cloneConfiguration(normalized.configuration);
    const colCount = normalized.dropzones.length || 1;
    return {
        kind: 'layout',
        draftId: meta.draftId ?? genDraftId(),
        isNew: meta.isNew ?? false,
        sourceRegionName: meta.sourceRegionName,
        stagingId: meta.stagingId,
        layoutTemplateUuid: normalized.layout_template_uuid,
        name: normalized.name,
        configuration: config,
        columnWidths: extractColumnWidths(config, colCount),
        dropzones: normalized.dropzones.map((dropzone) => ({
            dropzoneId: genDraftId(),
            configuration: cloneConfiguration(dropzone.configuration),
            widgets: dropzone.widgets.map((widget) =>
                createDraftWidget(widget, {
                    isNew: meta.isNew,
                    sourceRegionName: meta.isNew ? meta.sourceRegionName : undefined,
                })),
        })),
    };
}

function cloneDraftWidgetItem(widgetItem: DraftWidget): DraftWidget {
    return createDraftWidget(widgetItem.widget, {
        isNew: true,
        sourceRegionName: widgetItem.sourceRegionName,
    });
}

function cloneDraftLayoutItem(layoutItem: DraftLayout): DraftLayout {
    // Duplicates intentionally drop staging linkage so a copied draft entity does not
    // change the source-panel checkbox state for the original source item.
    return {
        kind: 'layout',
        draftId: genDraftId(),
        isNew: true,
        sourceRegionName: layoutItem.sourceRegionName,
        layoutTemplateUuid: layoutItem.layoutTemplateUuid,
        name: layoutItem.name,
        configuration: cloneConfiguration(layoutItem.configuration),
        columnWidths: layoutItem.columnWidths ? [...layoutItem.columnWidths] : undefined,
        dropzones: layoutItem.dropzones.map((dropzone) => ({
            dropzoneId: genDraftId(),
            configuration: cloneConfiguration(dropzone.configuration),
            widgets: dropzone.widgets.map(cloneDraftWidgetItem),
        })),
    };
}

/**
 * Normalizes any source node into the draft representation used by the destination editor.
 */
export function createDraftRegionItem(
    node: LayoutNode | WidgetNode,
    meta: DraftMeta = {},
): DraftRegionItem {
    const normalized = normalizeContentNode(node);
    return normalized.type === 'layout'
        ? createDraftLayout(normalized, meta)
        : createDraftWidget(normalized, meta);
}

/**
 * Converts the editor draft back into a publishable BC node while stripping the draft-only
 * metadata fields (`draftId`, `isNew`, `stagingId`, etc.). Column widths are serialized
 * back into `configuration.columnWeights` as percent strings so BC preserves proportions.
 */
export function draftRegionItemToNode(item: DraftRegionItem): LayoutNode | WidgetNode {
    if (isDraftWidget(item)) {
        return normalizeContentNode(item.widget) as WidgetNode;
    }

    const configuration = cloneConfiguration(item.configuration) as Record<string, unknown>;
    if (item.columnWidths && item.columnWidths.length === item.dropzones.length) {
        configuration.columnWeights = columnWidthsToWeights(item.columnWidths);
    }

    return {
        type: 'layout',
        layout_template_uuid: item.layoutTemplateUuid,
        name: item.name,
        configuration,
        dropzones: item.dropzones.map((dropzone) => ({
            configuration: cloneConfiguration(dropzone.configuration),
            widgets: dropzone.widgets.map((widget) =>
                normalizeContentNode(widget.widget) as WidgetNode,
            ),
        })),
    };
}

/**
 * Counts top-level draft items plus nested layout widgets for UI badges and save-button gating.
 */
export function countDraftEntries(regions: DraftRegion[]): number {
    return regions.reduce((total, region) => total + region.items.reduce((regionTotal, item) => {
        if (isDraftWidget(item)) return regionTotal + 1;
        return regionTotal + 1 + item.dropzones.reduce(
            (dropzoneTotal, dropzone) => dropzoneTotal + dropzone.widgets.length,
            0,
        );
    }, 0), 0);
}

/**
 * Recursively collects source linkage ids from top-level items and nested layout widgets.
 * The source panel uses this to keep checkbox state synchronized after drag/reorder moves.
 */
export function collectDraftStagingIds(regions: DraftRegion[]): Set<string> {
    const ids = new Set<string>();

    for (const region of regions) {
        for (const item of region.items) {
            if (item.stagingId) ids.add(item.stagingId);
            if (isDraftLayout(item)) {
                for (const dropzone of item.dropzones) {
                    for (const widget of dropzone.widgets) {
                        if (widget.stagingId) ids.add(widget.stagingId);
                    }
                }
            }
        }
    }

    return ids;
}

export function hasDraftStagingId(regions: DraftRegion[], stagingId: string): boolean {
    return collectDraftStagingIds(regions).has(stagingId);
}

/**
 * Copy All only seeds top-level source items. Nested layout widgets ride along with
 * their parent layout instead of being staged individually.
 */
export function collectSourceTopLevelStagingIds(regions: Region[]): string[] {
    return regions.flatMap((region) =>
        region.children.map((_, childIdx) => buildSourceStagingId(region.name, childIdx)),
    );
}

/**
 * Seeds missing top-level source items into the destination draft without disturbing
 * anything the merchant already arranged there.
 */
export function addAllSourceItemsToDraft(
    draftRegions: DraftRegion[],
    sourceRegions: Region[],
): DraftRegion[] {
    let next = draftRegions;

    for (const region of sourceRegions) {
        for (const [childIdx, child] of region.children.entries()) {
            const stagingId = buildSourceStagingId(region.name, childIdx);
            if (hasDraftStagingId(next, stagingId)) continue;

            next = insertRegionItem(
                next,
                region.name,
                createDraftRegionItem(child, {
                    isNew: true,
                    sourceRegionName: region.name,
                    stagingId,
                }),
            );
        }
    }

    return next;
}

function findInDraftRegions(
    regions: DraftRegion[],
    predicate: (item: DraftRegionItem | DraftWidget) => boolean,
): DraftLocation | undefined {
    // Search top-level regions first, then descend into layout dropzones so one helper
    // can power remove/reorder/duplicate flows for both nesting levels.
    for (const region of regions) {
        for (const [index, item] of region.items.entries()) {
            if (!predicate(item)) {
                if (isDraftLayout(item)) {
                    for (const dropzone of item.dropzones) {
                        const widgetIndex = dropzone.widgets.findIndex((widget) => predicate(widget));
                        if (widgetIndex !== -1) {
                            return {
                                kind: 'layout-widget',
                                item: dropzone.widgets[widgetIndex],
                                regionName: region.regionName,
                                layoutDraftId: item.draftId,
                                dropzoneId: dropzone.dropzoneId,
                                index: widgetIndex,
                            };
                        }
                    }
                }
                continue;
            }

            return isDraftWidget(item)
                ? { kind: 'region-widget', item, regionName: region.regionName, index }
                : { kind: 'region-layout', item, regionName: region.regionName, index };
        }
    }

    return undefined;
}

export function findDraftLocation(
    regions: DraftRegion[],
    draftId: string,
): DraftLocation | undefined {
    return findInDraftRegions(regions, (item) => item.draftId === draftId);
}

export function findDraftLocationByStagingId(
    regions: DraftRegion[],
    stagingId: string,
): DraftLocation | undefined {
    return findInDraftRegions(regions, (item) => item.stagingId === stagingId);
}

/**
 * Removes a draft entity regardless of whether it lives at the region root or inside
 * a layout dropzone.
 */
export function removeDraftEntity(regions: DraftRegion[], draftId: string): DraftRegion[] {
    return regions.map((region) => ({
        ...region,
        items: region.items
            .filter((item) => item.draftId !== draftId)
            .map((item) => {
                if (!isDraftLayout(item)) return item;
                return {
                    ...item,
                    dropzones: item.dropzones.map((dropzone) => ({
                        ...dropzone,
                        widgets: dropzone.widgets.filter((widget) => widget.draftId !== draftId),
                    })),
                };
            }),
    }));
}

/**
 * Removes the first draft entity sourced from a given checkbox selection. This keeps
 * source-panel uncheck operations independent from any duplicated draft-only clones.
 */
export function removeDraftByStagingId(regions: DraftRegion[], stagingId: string): DraftRegion[] {
    return regions.map((region) => ({
        ...region,
        items: region.items
            .filter((item) => item.stagingId !== stagingId)
            .map((item) => {
                if (!isDraftLayout(item)) return item;
                return {
                    ...item,
                    dropzones: item.dropzones.map((dropzone) => ({
                        ...dropzone,
                        widgets: dropzone.widgets.filter((widget) => widget.stagingId !== stagingId),
                    })),
                };
            }),
    }));
}

/**
 * Duplicates a draft entity in place so the new clone stays adjacent to the original,
 * matching user expectations for "duplicate then tweak".
 */
export function duplicateDraftEntity(regions: DraftRegion[], draftId: string): DraftRegion[] {
    const location = findDraftLocation(regions, draftId);
    if (!location) return regions;

    if (location.kind === 'region-widget' || location.kind === 'region-layout') {
        return regions.map((region) => {
            if (region.regionName !== location.regionName) return region;
            const items = [...region.items];
            const clone = isDraftWidget(location.item)
                ? cloneDraftWidgetItem(location.item)
                : cloneDraftLayoutItem(location.item);
            items.splice(location.index + 1, 0, clone);
            return { ...region, items };
        });
    }

    return regions.map((region) => ({
        ...region,
        items: region.items.map((item) => {
            if (!isDraftLayout(item) || item.draftId !== location.layoutDraftId) return item;

            return {
                ...item,
                dropzones: item.dropzones.map((dropzone) => {
                    if (dropzone.dropzoneId !== location.dropzoneId) return dropzone;
                    const widgets = [...dropzone.widgets];
                    widgets.splice(location.index + 1, 0, cloneDraftWidgetItem(location.item));
                    return { ...dropzone, widgets };
                }),
            };
        }),
    }));
}

/**
 * Inserts a top-level draft item into an existing region, or materializes the region
 * if the destination snapshot does not contain it yet.
 */
/** Appends an empty region to the list if it does not already exist. */
export function ensureRegion(regions: DraftRegion[], regionName: string): DraftRegion[] {
    if (regions.some((r) => r.regionName === regionName)) return regions;
    return [...regions, { regionName, items: [] }];
}

export function insertRegionItem(
    regions: DraftRegion[],
    regionName: string,
    item: DraftRegionItem,
    insertBeforeDraftId?: string,
): DraftRegion[] {
    let foundRegion = false;

    const next = regions.map((region) => {
        if (region.regionName !== regionName) return region;
        foundRegion = true;
        const items = [...region.items];
        const index = insertBeforeDraftId
            ? items.findIndex((entry) => entry.draftId === insertBeforeDraftId)
            : -1;
        items.splice(index === -1 ? items.length : index, 0, item);
        return { ...region, items };
    });

    if (foundRegion) return next;
    return [...next, { regionName, items: [item] }];
}

/**
 * Layout dropzones can only contain widgets. Callers are expected to prevent layouts
 * from being inserted here.
 */
export function insertDropzoneWidget(
    regions: DraftRegion[],
    layoutDraftId: string,
    dropzoneId: string,
    widget: DraftWidget,
    insertBeforeDraftId?: string,
): DraftRegion[] {
    return regions.map((region) => ({
        ...region,
        items: region.items.map((item) => {
            if (!isDraftLayout(item) || item.draftId !== layoutDraftId) return item;

            return {
                ...item,
                dropzones: item.dropzones.map((dropzone) => {
                    if (dropzone.dropzoneId !== dropzoneId) return dropzone;
                    const widgets = [...dropzone.widgets];
                    const index = insertBeforeDraftId
                        ? widgets.findIndex((entry) => entry.draftId === insertBeforeDraftId)
                        : -1;
                    widgets.splice(index === -1 ? widgets.length : index, 0, widget);
                    return { ...dropzone, widgets };
                }),
            };
        }),
    }));
}

function buildColumnWeights(
    count: number,
    existing: unknown,
): string[] | number[] {
    // Preserve the original number-vs-percent convention so edited layouts stay close
    // to the shape BigCommerce returned for that template.
    const weights = Array.from({ length: count }, () => `${(100 / count).toFixed(6)}%`);
    if (Array.isArray(existing) && existing.every((value) => typeof value === 'number')) {
        return Array.from({ length: count }, () => Number((1 / count).toFixed(6)));
    }
    return weights;
}

/**
 * Updates per-column widths on the 12-unit grid. The caller is responsible for
 * ensuring the widths sum to 12 and each is at least 1.
 */
export function updateLayoutColumnWidths(
    regions: DraftRegion[],
    layoutDraftId: string,
    newWidths: number[],
): DraftRegion[] {
    return regions.map((region) => ({
        ...region,
        items: region.items.map((item) => {
            if (!isDraftLayout(item) || item.draftId !== layoutDraftId) return item;
            return { ...item, columnWidths: newWidths };
        }),
    }));
}

/**
 * Column edits are purely client-side until Save. When columns shrink, overflow widgets
 * are appended into the last retained column so no content is silently discarded.
 * Changing column count resets widths to equal proportions.
 */
export function updateLayoutColumnCount(
    regions: DraftRegion[],
    layoutDraftId: string,
    nextCount: number,
): DraftRegion[] {
    const clamped = Math.max(1, Math.min(6, nextCount));

    return regions.map((region) => ({
        ...region,
        items: region.items.map((item) => {
            if (!isDraftLayout(item) || item.draftId !== layoutDraftId) return item;

            if (item.dropzones.length === clamped) return item;

            const baseDropzones = [...item.dropzones];
            let dropzones: DraftDropzone[];

            if (clamped > baseDropzones.length) {
                const template = baseDropzones.at(-1);
                dropzones = [
                    ...baseDropzones,
                    ...Array.from({ length: clamped - baseDropzones.length }, () => ({
                        dropzoneId: genDraftId(),
                        configuration: cloneConfiguration(template?.configuration),
                        widgets: [],
                    })),
                ];
            } else {
                const retained = baseDropzones.slice(0, clamped).map((dropzone) => ({
                    ...dropzone,
                    widgets: [...dropzone.widgets],
                }));
                const overflowWidgets = baseDropzones
                    .slice(clamped)
                    .flatMap((dropzone) => dropzone.widgets);
                retained[retained.length - 1] = {
                    ...retained[retained.length - 1],
                    widgets: [...retained[retained.length - 1].widgets, ...overflowWidgets],
                };
                dropzones = retained;
            }

            return {
                ...item,
                configuration: {
                    ...item.configuration,
                    columnWeights: buildColumnWeights(
                        clamped,
                        (item.configuration as { columnWeights?: unknown }).columnWeights,
                    ),
                },
                // Reset to equal widths whenever the column count changes.
                columnWidths: equalColumnWidths(clamped),
                dropzones,
            };
        }),
    }));
}

/** Moves a top-level region item to a different region, appended at the end. */
export function moveItemToRegion(
    regions: DraftRegion[],
    draftId: string,
    targetRegionName: string,
): DraftRegion[] {
    const location = findDraftLocation(regions, draftId);
    if (!location || location.regionName === targetRegionName) return regions;
    const withoutItem = removeDraftEntity(regions, draftId);
    return insertRegionItem(ensureRegion(withoutItem, targetRegionName), targetRegionName, location.item);
}

