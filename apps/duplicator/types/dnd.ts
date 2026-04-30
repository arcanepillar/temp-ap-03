import type { Dropzone, WidgetNode, LayoutNode } from './content';

/**
 * Drag/drop and destination-draft types shared across the source panel, destination
 * editor, and duplication services.
 */

// Data attached to every draggable source widget (read via active.data.current in onDragEnd).
export interface DragWidgetData {
    type: 'source-widget';
    widget: WidgetNode;
    sourceRegionName: string;
    stagingId: string; // Pre-generated unique id for this drag item.
}

// Data attached to every draggable source layout (whole layout drag).
export interface DragLayoutData {
    type: 'source-layout';
    layout: LayoutNode;
    sourceRegionName: string;
    stagingId: string;
}

// Union of all source drag data shapes.
export type DragSourceData = DragWidgetData | DragLayoutData;

// Legacy staged-item types retained for compatibility with older selective-copy flows.
export interface StagedWidget {
    stagingId: string;       // Stable id used by dnd-kit SortableContext.
    widget: WidgetNode;
    sourceRegionName: string;
    targetRegionName: string;
    sortOrder: number;
}

// A layout that has been staged for selective copy (whole layout).
export interface StagedLayout {
    stagingId: string;
    layout: LayoutNode;
    sourceRegionName: string;
    targetRegionName: string;
    sortOrder: number;
}

// Union of staged item shapes.
export type StagedItem = StagedWidget | StagedLayout;

// Type guards.
export function isStagedWidget(item: StagedItem): item is StagedWidget {
    return 'widget' in item;
}
export function isStagedLayout(item: StagedItem): item is StagedLayout {
    return 'layout' in item;
}

// ── Destination draft (unified editor) ────────────────────────────────────────

interface DraftBase {
    draftId: string;              // Unique stable id, prefixed "draft::".
    isNew: boolean;               // False = from existing destination snapshot.
    sourceRegionName?: string;    // Only set for items seeded from the source panel.
    stagingId?: string;           // Links back to a source checkbox state when applicable.
}

export interface DraftWidget extends DraftBase {
    kind: 'widget';
    widget: WidgetNode;
}

export interface DraftDropzone {
    dropzoneId: string;
    configuration: Dropzone['configuration'];
    widgets: DraftWidget[];
}

export interface DraftLayout extends DraftBase {
    kind: 'layout';
    layoutTemplateUuid: string;
    name: string;
    configuration: Record<string, unknown>;
    dropzones: DraftDropzone[];
    /** Per-column widths on the 12-unit grid. Must sum to 12, min 1 per column.
     *  Absent = equal widths. Set on creation from source columnWeights; editable via the resize handle. */
    columnWidths?: number[];
}

export type DraftRegionItem = DraftWidget | DraftLayout;

export interface DraftRegion {
    regionName: string;
    items: DraftRegionItem[];
}

export function isDraftWidget(item: DraftRegionItem): item is DraftWidget {
    return item.kind === 'widget';
}

export function isDraftLayout(item: DraftRegionItem): item is DraftLayout {
    return item.kind === 'layout';
}

/**
 * Generates ids for client-only draft entities. They only need to be unique within
 * the browser session; persisted BC content gets real ids from the API layer.
 */
let _draftSeq = 0;
export function genDraftId(): string {
    return `draft::${Date.now()}-${++_draftSeq}`;
}

// ── ID prefix constants ────────────────────────────────────────────────────────

// Source draggable ids.
export const SRC_ID_PREFIX = 'src::';
export const toSrcId = (stagingId: string) => `${SRC_ID_PREFIX}${stagingId}`;

// Destination draft item ids.
export const DRAFT_ID_PREFIX = 'draft::';

export const DRAFT_DROPZONE_PREFIX = 'draft-dropzone::';
export const toDraftDropzoneId = (dropzoneId: string) => `${DRAFT_DROPZONE_PREFIX}${dropzoneId}`;

// Destination region drop targets.
export const DEST_REGION_PREFIX = 'dest::';
export const toDestId = (regionName: string) => `${DEST_REGION_PREFIX}${regionName}`;
export const fromDestId = (id: string) => id.slice(DEST_REGION_PREFIX.length);
