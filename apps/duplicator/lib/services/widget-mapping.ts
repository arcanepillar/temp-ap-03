import type { Region, WidgetNode, LayoutNode } from '../../types';

/**
 * A widget type found in the source regions during cross-channel/cross-store import analysis.
 * Auto-resolved widgets have a `destUuid` pre-filled by exact name match against the
 * destination store's template list; unresolved widgets have `destUuid: null` and require
 * manual selection.
 */
export interface MappedWidget {
    /** Widget template name from the source — used as the stable deduplication key. */
    widgetName: string;
    /** Original store-scoped UUID from the export — invalid in the destination store. */
    originalUuid: string;
    /**
     * Pre-filled destination UUID when auto-resolved by name, or null when no match
     * is found in the destination store's template list.
     */
    destUuid: string | null;
    /** True when the UUID was matched automatically and no user action is required. */
    autoResolved: boolean;
}

/**
 * A mapping decision made by the user for a widget type.
 * `destUuid: null` means "skip this widget" — it will be removed from the regions.
 */
export interface WidgetMappingDecision {
    widgetName: string;
    /** Destination store UUID to substitute, or null to drop the widget entirely. */
    destUuid: string | null;
}

export interface ResolveResult {
    /**
     * All distinct widget types found in the regions, with auto-resolved UUIDs
     * pre-filled where possible. The mapping UI shows this full list so users
     * can review and override auto-resolved mappings or fill in unresolved ones.
     */
    allWidgets: MappedWidget[];
    /** True when every widget was auto-resolved and no user action is required. */
    fullyResolved: boolean;
}

type ContentNode = LayoutNode | WidgetNode;

/**
 * Analyses every widget in the regions against the destination store's template list.
 * Returns the full set of distinct widget types with auto-resolution pre-applied where
 * possible, plus a `fullyResolved` flag for callers that want to skip the mapping UI
 * when no manual action is needed.
 *
 * Resolution strategy: exact `name` match against the destination template list.
 * Widget template names are consistent for the same logical widget across channels and
 * stores (set by whoever provisioned the template).
 */
export function resolveWidgetUuids(
    regions: Region[],
    destTemplates: { uuid: string; name: string }[],
): ResolveResult {
    const byName = new Map<string, string>(
        destTemplates.map((t) => [t.name, t.uuid]),
    );

    // Collect one entry per distinct widget name.
    const widgetMap = new Map<string, MappedWidget>();

    function collectWidget(w: WidgetNode): void {
        if (widgetMap.has(w.name)) return;

        const destUuid = byName.get(w.name) ?? null;
        widgetMap.set(w.name, {
            widgetName: w.name,
            originalUuid: w.widget_template_uuid,
            destUuid,
            autoResolved: destUuid !== null,
        });
    }

    function collectNode(node: ContentNode): void {
        // BC exports sometimes omit the `type` field — infer from shape.
        // A node with dropzones is a layout; anything else is treated as a widget.
        const isLayout = node.type === 'layout' || ('dropzones' in node && Array.isArray((node as unknown as LayoutNode).dropzones));
        if (!isLayout) { collectWidget(node as WidgetNode); return; }
        for (const dz of (node as unknown as LayoutNode).dropzones) dz.widgets.forEach(collectWidget);
    }

    for (const region of regions) region.children.forEach(collectNode);

    const allWidgets = Array.from(widgetMap.values());
    const fullyResolved = allWidgets.every((w) => w.destUuid !== null);

    return { allWidgets, fullyResolved };
}

/**
 * Applies user-provided mapping decisions to regions. Widgets mapped to a destination
 * UUID get that UUID substituted; widgets mapped to `null` are dropped from their
 * parent region/dropzone.
 */
export function applyMappingDecisions(
    regions: Region[],
    decisions: WidgetMappingDecision[],
): Region[] {
    const decisionMap = new Map<string, string | null>(
        decisions.map((d) => [d.widgetName, d.destUuid]),
    );

    function applyWidget(w: WidgetNode): WidgetNode | null {
        // Widgets not present in the decision map were not shown to the user — pass through
        // unchanged. This only occurs if regions contain widget types that resolveWidgetUuids
        // did not collect (shouldn't happen in practice, but guards against stale state).
        if (!decisionMap.has(w.name)) return w;
        const destUuid = decisionMap.get(w.name) ?? null;
        if (destUuid === null) return null;
        return { ...w, widget_template_uuid: destUuid };
    }

    function applyNode(node: ContentNode): ContentNode | null {
        // Infer type from shape in case the export omitted the `type` field.
        const isLayout = node.type === 'layout' || ('dropzones' in node && Array.isArray((node as unknown as LayoutNode).dropzones));
        if (!isLayout) return applyWidget(node as WidgetNode);
        const mappedDropzones = (node as unknown as LayoutNode).dropzones.map((dz) => ({
            ...dz,
            widgets: dz.widgets.map(applyWidget).filter((w): w is WidgetNode => w !== null),
        }));
        return { ...node, dropzones: mappedDropzones };
    }

    return regions.map((region) => ({
        ...region,
        children: region.children
            .map(applyNode)
            .filter((n): n is ContentNode => n !== null),
    }));
}
