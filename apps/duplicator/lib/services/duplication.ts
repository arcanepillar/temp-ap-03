import type {
    DraftRegion,
    PageSnapshot,
    FilteredSnapshot,
    Region,
    ItemSelection,
    LayoutNode,
    WidgetNode,
} from '../../types';
import { draftRegionItemToNode } from './destination-draft';

type ContentNode = LayoutNode | WidgetNode;
type LooseRecord = Record<string, unknown>;

/**
 * Normalization and merge helpers for BigCommerce page-widget snapshots. BC payloads
 * are not always shape-stable, so these utilities repair missing type metadata before
 * the rest of the app reasons about layouts vs widgets.
 */
function isRecord(value: unknown): value is LooseRecord {
    return typeof value === 'object' && value !== null;
}

function normalizeWidgetNode(node: unknown): WidgetNode {
    const widget = isRecord(node) ? node : {};

    return {
        ...widget,
        type: 'widget',
        name: typeof widget.name === 'string' && widget.name.length > 0 ? widget.name : 'Widget',
        widget_template_uuid:
            typeof widget.widget_template_uuid === 'string'
                ? widget.widget_template_uuid
                : '',
        version_uuid:
            typeof widget.version_uuid === 'string' ? widget.version_uuid : undefined,
        current_version_uuid:
            typeof widget.current_version_uuid === 'string' ? widget.current_version_uuid : undefined,
        description:
            typeof widget.description === 'string' ? widget.description : undefined,
        configuration: isRecord(widget.configuration) ? widget.configuration : {},
        storefront_api_query_params: isRecord(widget.storefront_api_query_params)
            ? widget.storefront_api_query_params
            : undefined,
    };
}

function normalizeLayoutNode(node: unknown): LayoutNode {
    const layout = isRecord(node) ? node : {};
    const rawDropzones = Array.isArray(layout.dropzones) ? layout.dropzones : [];

    return {
        ...layout,
        type: 'layout',
        name: typeof layout.name === 'string' && layout.name.length > 0 ? layout.name : 'Layout',
        layout_template_uuid:
            typeof layout.layout_template_uuid === 'string'
                ? layout.layout_template_uuid
                : '',
        configuration: isRecord(layout.configuration) ? layout.configuration : {},
        dropzones: rawDropzones.map((dropzone) => {
            const dz = isRecord(dropzone) ? dropzone : {};
            return {
                ...dz,
                configuration: isRecord(dz.configuration) ? dz.configuration : {},
                widgets: Array.isArray(dz.widgets)
                    ? dz.widgets.map(normalizeWidgetNode)
                    : [],
            };
        }),
    };
}

/**
 * Layout snapshots sometimes arrive without an explicit `type`, so infer them from
 * the presence of dropzones/layout template metadata before the UI touches them.
 */
export function normalizeContentNode(node: unknown): ContentNode {
    const content = isRecord(node) ? node : {};
    const explicitType = content.type;

    if (
        explicitType === 'layout' ||
        Array.isArray(content.dropzones) ||
        typeof content.layout_template_uuid === 'string'
    ) {
        return normalizeLayoutNode(content);
    }

    return normalizeWidgetNode(content);
}

/**
 * Applies content-node normalization across an already assembled Region[] payload.
 */
export function normalizeRegions(regions: Region[]): Region[] {
    return regions.map((region) => ({
        ...region,
        children: region.children.map((child) => normalizeContentNode(child)),
    }));
}

/**
 * Global regions are managed elsewhere in BigCommerce and should never be copied into
 * page-specific publishes, so keep them separate for the UI to display as read-only.
 */
export function filterGlobalRegions(snapshot: PageSnapshot): FilteredSnapshot {
    const regions = snapshot.regions
        .filter((r) => !r.name.endsWith('--global'))
        .map((region) => ({
            ...region,
            children: region.children.map((child) => normalizeContentNode(child)),
        }));
    const globalRegions = snapshot.regions
        .filter((r) => r.name.endsWith('--global'))
        .map((r) => r.name);
    return { regions, globalRegions };
}

/**
 * Legacy selective-copy builder kept for non-draft callers and tests. The new Pro
 * editor usually sends `finalRegions`, but this still reconstructs a publish payload
 * from per-item selections when needed.
 */
export function buildSelectivePayload(
    sourceRegions: Region[],
    selections: ItemSelection[],
): Region[] {
    // Group first so we can preserve region membership while still sorting within each region.
    const byRegion = new Map<string, ItemSelection[]>();
    for (const sel of selections) {
        const existing = byRegion.get(sel.targetRegionName) ?? [];
        byRegion.set(sel.targetRegionName, [...existing, sel]);
    }

    const result: Region[] = [];
    for (const [regionName, sels] of byRegion) {
        // `targetSortOrder` is the only stable ordering signal the legacy payload provides.
        const sorted = [...sels].sort((a, b) => a.targetSortOrder - b.targetSortOrder);
        const children = sorted.map((s) => s.item);

        // Reuse the source region shell when possible so BigCommerce receives a familiar
        // structure for that region name.
        const sourceRegion = sourceRegions.find((r) => r.name === regionName);
        if (sourceRegion) {
            result.push({ ...sourceRegion, children });
        } else {
            result.push({ name: regionName, children });
        }
    }

    return result;
}

/**
 * Merge mode appends incoming region children after the destination's existing items.
 * It is intentionally non-destructive and does not attempt deduplication.
 */
export function mergeRegions(existing: Region[], incoming: Region[]): Region[] {
    const merged = existing.map((existingRegion) => {
        const match = incoming.find((r) => r.name === existingRegion.name);
        if (!match) return existingRegion;
        return {
            ...existingRegion,
            children: [...existingRegion.children, ...match.children],
        };
    });

    // Append any incoming regions that had no match in existing
    const existingNames = new Set(existing.map((r) => r.name));
    const newRegions = incoming.filter((r) => !existingNames.has(r.name));

    return [...merged, ...newRegions];
}

/**
 * Smart merge: for each incoming region, evict destination items whose
 * `widget_template_uuid` is already present in the source (replacing stale versions),
 * then append the incoming items. Preserves destination-only widgets that have no
 * counterpart in the source. New source-only regions are appended as-is.
 */
export function smartMergeRegions(existing: Region[], incoming: Region[]): Region[] {
    const incomingMap = new Map(incoming.map((r) => [r.name, r]));

    const merged = existing.map((existingRegion) => {
        const match = incomingMap.get(existingRegion.name);
        if (!match) return existingRegion;

        // Collect template UUIDs being brought in so we can evict stale copies.
        const incomingUuids = new Set<string>();
        for (const child of match.children) {
            const uuid =
                child.type === 'widget'
                    ? child.widget_template_uuid
                    : child.layout_template_uuid;
            if (uuid) incomingUuids.add(uuid);
        }

        const retained = existingRegion.children.filter((child) => {
            const uuid =
                child.type === 'widget'
                    ? child.widget_template_uuid
                    : child.layout_template_uuid;
            return !uuid || !incomingUuids.has(uuid);
        });

        return {
            ...existingRegion,
            children: [...retained, ...match.children],
        };
    });

    const existingNames = new Set(existing.map((r) => r.name));
    const newRegions = incoming.filter((r) => !existingNames.has(r.name));

    return [...merged, ...newRegions];
}

/**
 * Converts the client draft model back into BigCommerce's publish payload. Empty
 * regions are omitted because BC only cares about regions that contribute content.
 */
export function buildFinalRegionsFromDraft(
    draftRegions: DraftRegion[],
): Region[] {
    return draftRegions
        .filter((dr) => dr.items.length > 0)
        .map((dr) => ({
            name: dr.regionName,
            children: dr.items.map((item) => normalizeContentNode(draftRegionItemToNode(item))),
        }));
}

/**
 * Counts widgets for duplication history. Layout containers are metadata only, so the
 * audit log measures their nested widget count instead of the layout count.
 */
export function countWidgets(regions: Region[]): number {
    let count = 0;
    for (const region of regions) {
        for (const child of region.children) {
            if (child.type === 'widget') {
                count++;
            } else {
                for (const dz of child.dropzones) {
                    count += dz.widgets.length;
                }
            }
        }
    }
    return count;
}

