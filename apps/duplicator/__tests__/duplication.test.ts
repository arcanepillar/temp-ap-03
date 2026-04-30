import { describe, it, expect } from 'vitest';
import {
    filterGlobalRegions,
    buildSelectivePayload,
    buildFinalRegionsFromDraft,
    mergeRegions,
    smartMergeRegions,
    normalizeRegions,
    countWidgets,
} from '../lib/services/duplication';
import {
    addAllSourceItemsToDraft,
    buildSourceStagingId,
    collectSourceTopLevelStagingIds,
    createDraftLayout,
    duplicateDraftEntity,
} from '../lib/services/destination-draft';
import type {
    DraftLayout,
    DraftRegion,
    DraftWidget,
    PageSnapshot,
    Region,
    WidgetNode,
    LayoutNode,
    ItemSelection,
} from '../types';

// ── Fixtures ──────────────────────────────────────────────────────────────────

const widget = (uuid: string, name = 'Widget'): WidgetNode => ({
    type: 'widget',
    widget_template_uuid: uuid,
    name,
    configuration: {},
});

const layout = (name: string, ...widgetRows: WidgetNode[][]): LayoutNode => ({
    type: 'layout',
    layout_template_uuid: `lt-${name}`,
    name,
    configuration: {},
    dropzones: widgetRows.map((widgets) => ({ configuration: {}, widgets })),
});

const region = (name: string, ...children: (WidgetNode | LayoutNode)[]): Region => ({
    name,
    children,
});

const snapshot = (...regions: Region[]): PageSnapshot => ({ regions });

// Helper: build an ItemSelection for a widget
const sel = (
    targetRegion: string,
    item: WidgetNode | LayoutNode,
    order = 0,
    sourceRegion = targetRegion,
): ItemSelection => ({
    sourceRegionName: sourceRegion,
    targetRegionName: targetRegion,
    targetSortOrder: order,
    item,
});

// ── filterGlobalRegions ───────────────────────────────────────────────────────

describe('filterGlobalRegions', () => {
    it('separates --global regions from page regions', () => {
        const result = filterGlobalRegions(snapshot(
            region('header', widget('w1')),
            region('header--global', widget('w2')),
            region('footer--global'),
        ));

        expect(result.regions).toHaveLength(1);
        expect(result.regions[0].name).toBe('header');
        expect(result.globalRegions).toEqual(['header--global', 'footer--global']);
    });

    it('returns all regions when none are global', () => {
        const { regions, globalRegions } = filterGlobalRegions(snapshot(
            region('content', widget('w1')),
            region('sidebar'),
        ));
        expect(regions).toHaveLength(2);
        expect(globalRegions).toHaveLength(0);
    });

    it('returns empty arrays for an empty snapshot', () => {
        const { regions, globalRegions } = filterGlobalRegions({ regions: [] });
        expect(regions).toHaveLength(0);
        expect(globalRegions).toHaveLength(0);
    });

    it('normalizes missing child type fields from BC snapshots', () => {
        const result = filterGlobalRegions(snapshot(
            region(
                'content',
                {
                    widget_template_uuid: 'w1',
                    name: 'Hero Banner',
                    configuration: {},
                } as unknown as WidgetNode,
                {
                    layout_template_uuid: 'lt-hero',
                    name: 'Hero Layout',
                    configuration: {},
                    dropzones: [
                        {
                            configuration: {},
                            widgets: [
                                {
                                    widget_template_uuid: 'nested-1',
                                    name: 'Nested CTA',
                                    configuration: {},
                                } as unknown as WidgetNode,
                            ],
                        },
                    ],
                } as unknown as LayoutNode,
            ),
        ));

        expect(result.regions[0].children[0]).toMatchObject({
            type: 'widget',
            widget_template_uuid: 'w1',
        });
        expect(result.regions[0].children[1]).toMatchObject({
            type: 'layout',
            layout_template_uuid: 'lt-hero',
        });
        expect((result.regions[0].children[1] as LayoutNode).dropzones[0].widgets[0]).toMatchObject({
            type: 'widget',
            widget_template_uuid: 'nested-1',
        });
    });
});

// ── countWidgets ──────────────────────────────────────────────────────────────

describe('countWidgets', () => {
    it('counts direct widget children', () => {
        expect(countWidgets([
            region('header', widget('w1'), widget('w2')),
            region('footer', widget('w3')),
        ])).toBe(3);
    });

    it('counts widgets inside layout dropzones', () => {
        const regions: Region[] = [{
            name: 'content',
            children: [{
                type: 'layout',
                layout_template_uuid: 'lt1',
                name: '2-Col',
                configuration: {},
                dropzones: [
                    { configuration: {}, widgets: [widget('w1'), widget('w2')] },
                    { configuration: {}, widgets: [widget('w3')] },
                ],
            }],
        }];
        expect(countWidgets(regions)).toBe(3);
    });

    it('returns 0 for empty regions', () => {
        expect(countWidgets([region('empty')])).toBe(0);
        expect(countWidgets([])).toBe(0);
    });

    it('handles mixed direct widgets and layouts', () => {
        const regions: Region[] = [{
            name: 'content',
            children: [
                widget('direct'),
                {
                    type: 'layout',
                    layout_template_uuid: 'lt1',
                    name: 'Layout',
                    configuration: {},
                    dropzones: [
                        { configuration: {}, widgets: [widget('w1'), widget('w2')] },
                    ],
                },
            ],
        }];
        expect(countWidgets(regions)).toBe(3);
    });
});

// ── buildSelectivePayload ─────────────────────────────────────────────────────

describe('buildSelectivePayload', () => {
    const sourceRegions: Region[] = [
        region('header', widget('w1', 'Banner'), widget('w2', 'Nav')),
        region('content', widget('w3', 'Hero'), widget('w4', 'Text')),
    ];

    it('builds a single-region payload from widget selections', () => {
        const w1 = widget('w1', 'Banner');
        const result = buildSelectivePayload(sourceRegions, [sel('header', w1)]);

        expect(result).toHaveLength(1);
        expect(result[0].name).toBe('header');
        expect(result[0].children).toEqual([w1]);
    });

    it('respects targetSortOrder within a region', () => {
        const w3 = widget('w3', 'Hero');
        const w4 = widget('w4', 'Text');
        const result = buildSelectivePayload(sourceRegions, [
            sel('content', w4, 1),
            sel('content', w3, 0),
        ]);

        expect(result[0].children).toEqual([w3, w4]);
    });

    it('moves a widget to a different target region', () => {
        const w1 = widget('w1', 'Banner');
        const result = buildSelectivePayload(sourceRegions, [
            sel('content', w1, 0, 'header'),
        ]);

        expect(result).toHaveLength(1);
        expect(result[0].name).toBe('content');
        expect(result[0].children).toEqual([w1]);
    });

    it('handles multiple target regions', () => {
        const w1 = widget('w1', 'Banner');
        const w3 = widget('w3', 'Hero');
        const result = buildSelectivePayload(sourceRegions, [
            sel('header', w1),
            sel('content', w3),
        ]);

        expect(result).toHaveLength(2);
        expect(result.find(r => r.name === 'header')?.children).toEqual([w1]);
        expect(result.find(r => r.name === 'content')?.children).toEqual([w3]);
    });

    it('returns empty array for no selections', () => {
        expect(buildSelectivePayload(sourceRegions, [])).toEqual([]);
    });

    // ── Layout selections ─────────────────────────────────────────

    it('builds a payload containing a whole layout node', () => {
        const twoCol = layout('2-Col', [widget('w1', 'Left')], [widget('w2', 'Right')]);
        const sourceWithLayout: Region[] = [region('content', twoCol)];
        const result = buildSelectivePayload(sourceWithLayout, [sel('content', twoCol)]);

        expect(result).toHaveLength(1);
        expect(result[0].children).toHaveLength(1);
        expect(result[0].children[0]).toEqual(twoCol);
        expect((result[0].children[0] as LayoutNode).type).toBe('layout');
    });

    it('preserves sort order across mixed widget and layout selections', () => {
        const w1 = widget('w1', 'Banner');
        const twoCol = layout('2-Col', [widget('w2', 'Left')]);
        const sourceWithMixed: Region[] = [region('content', w1, twoCol)];

        const result = buildSelectivePayload(sourceWithMixed, [
            sel('content', twoCol, 0),
            sel('content', w1, 1),
        ]);

        expect(result[0].children[0]).toEqual(twoCol);
        expect(result[0].children[1]).toEqual(w1);
    });

    it('places a layout into a different target region than the source', () => {
        const twoCol = layout('Hero-Layout', [widget('w1')]);
        const sourceRegions2: Region[] = [
            region('header', twoCol),
            region('content'),
        ];

        const result = buildSelectivePayload(sourceRegions2, [
            sel('content', twoCol, 0, 'header'),
        ]);

        expect(result).toHaveLength(1);
        expect(result[0].name).toBe('content');
        expect((result[0].children[0] as LayoutNode).type).toBe('layout');
    });
});

// ── buildFinalRegionsFromDraft ────────────────────────────────────────────────

let draftSeq = 0;

const nextDraftId = () => `draft::test-${++draftSeq}`;

const draftWidgetItem = (node: WidgetNode): DraftWidget => ({
    kind: 'widget',
    draftId: nextDraftId(),
    isNew: false,
    widget: node,
});

const draftLayoutItem = (node: LayoutNode): DraftLayout =>
    createDraftLayout(node, { draftId: nextDraftId(), isNew: false });

const draftRegion = (name: string, ...nodes: (WidgetNode | LayoutNode)[]): DraftRegion => ({
    regionName: name,
    items: nodes.map((node) =>
        node.type === 'layout' ? draftLayoutItem(node) : draftWidgetItem(node),
    ),
});

describe('buildFinalRegionsFromDraft', () => {
    it('converts a simple draft region to a Region', () => {
        const w1 = widget('w1', 'Banner');
        const result = buildFinalRegionsFromDraft([draftRegion('header', w1)]);

        expect(result).toHaveLength(1);
        expect(result[0].name).toBe('header');
        expect(result[0].children).toEqual([w1]);
    });

    it('preserves item order from the draft', () => {
        const w1 = widget('w1', 'First');
        const w2 = widget('w2', 'Second');
        const w3 = widget('w3', 'Third');
        const result = buildFinalRegionsFromDraft([draftRegion('content', w3, w1, w2)]);

        expect(result[0].children).toEqual([w3, w1, w2]);
    });

    it('normalizes missing type fields before publishing', () => {
        const result = buildFinalRegionsFromDraft([
            {
                regionName: 'content',
                items: [
                    {
                        kind: 'widget',
                        draftId: nextDraftId(),
                        isNew: false,
                        widget: {
                            widget_template_uuid: 'w1',
                            name: 'Banner',
                            configuration: {},
                        } as unknown as WidgetNode,
                    } satisfies DraftWidget,
                    {
                        kind: 'layout',
                        draftId: nextDraftId(),
                        isNew: false,
                        layoutTemplateUuid: 'lt-two-col',
                        name: 'Two Column',
                        configuration: {},
                        dropzones: [
                            {
                                dropzoneId: nextDraftId(),
                                configuration: {},
                                widgets: [
                                    {
                                        kind: 'widget',
                                        draftId: nextDraftId(),
                                        isNew: false,
                                        widget: {
                                            widget_template_uuid: 'nested-1',
                                            name: 'Nested',
                                            configuration: {},
                                        } as unknown as WidgetNode,
                                    },
                                ],
                            },
                        ],
                    },
                ],
            } satisfies DraftRegion,
        ]);

        expect(result[0].children[0]).toMatchObject({
            type: 'widget',
            widget_template_uuid: 'w1',
        });
        expect(result[0].children[1]).toMatchObject({
            type: 'layout',
            layout_template_uuid: 'lt-two-col',
        });
        expect((result[0].children[1] as LayoutNode).dropzones[0].widgets[0]).toMatchObject({
            type: 'widget',
            widget_template_uuid: 'nested-1',
        });
    });

    it('handles multiple regions in order', () => {
        const w1 = widget('w1');
        const w2 = widget('w2');
        const result = buildFinalRegionsFromDraft([
            draftRegion('header', w1),
            draftRegion('content', w2),
        ]);

        expect(result).toHaveLength(2);
        expect(result[0].name).toBe('header');
        expect(result[1].name).toBe('content');
    });

    it('omits empty draft regions', () => {
        const w1 = widget('w1');
        const result = buildFinalRegionsFromDraft([
            draftRegion('header', w1),
            draftRegion('empty-sidebar'),   // no items
        ]);

        expect(result).toHaveLength(1);
        expect(result[0].name).toBe('header');
    });

    it('returns empty array when all regions are empty', () => {
        expect(buildFinalRegionsFromDraft([draftRegion('header')])).toEqual([]);
        expect(buildFinalRegionsFromDraft([])).toEqual([]);
    });

    it('includes layout nodes in final order', () => {
        const twoCol = layout('2-Col', [widget('w1'), widget('w2')]);
        const result = buildFinalRegionsFromDraft([draftRegion('content', twoCol)]);

        expect(result[0].children).toHaveLength(1);
        expect((result[0].children[0] as LayoutNode).type).toBe('layout');
    });

    it('interleaves existing and new items in final order (mixed draft)', () => {
        // Simulates a draft where existing item w1 is followed by new item twoCol,
        // then existing item w2 — reflecting a cross-origin ordered publish.
        const w1 = widget('w1', 'Existing Hero');
        const twoCol = layout('2-Col', [widget('w3', 'New Left')]);
        const w2 = widget('w2', 'Existing Footer');

        const result = buildFinalRegionsFromDraft([draftRegion('content', w1, twoCol, w2)]);

        expect(result[0].children).toHaveLength(3);
        expect((result[0].children[0] as WidgetNode).widget_template_uuid).toBe('w1');
        expect((result[0].children[1] as LayoutNode).type).toBe('layout');
        expect((result[0].children[2] as WidgetNode).widget_template_uuid).toBe('w2');
    });

    it('keeps nested layout widgets in their edited dropzones', () => {
        const result = buildFinalRegionsFromDraft([
            {
                regionName: 'content',
                items: [
                    {
                        kind: 'layout',
                        draftId: nextDraftId(),
                        isNew: false,
                        layoutTemplateUuid: 'lt-custom',
                        name: 'Custom Layout',
                        configuration: {},
                        dropzones: [
                            {
                                dropzoneId: nextDraftId(),
                                configuration: {},
                                widgets: [draftWidgetItem(widget('w1', 'Left'))],
                            },
                            {
                                dropzoneId: nextDraftId(),
                                configuration: {},
                                widgets: [draftWidgetItem(widget('w2', 'Right'))],
                            },
                        ],
                    },
                ],
            },
        ]);

        const layoutResult = result[0].children[0] as LayoutNode;
        expect(layoutResult.dropzones[0].widgets[0].widget_template_uuid).toBe('w1');
        expect(layoutResult.dropzones[1].widgets[0].widget_template_uuid).toBe('w2');
    });

    it('supports cross-region moves: widget placed in a different region', () => {
        const w1 = widget('w1', 'Banner');
        // w1 originated in header but the user moved it to content
        const result = buildFinalRegionsFromDraft([
            draftRegion('header'),          // now empty after move
            draftRegion('content', w1),     // w1 lives here now
        ]);

        expect(result).toHaveLength(1);
        expect(result[0].name).toBe('content');
        expect((result[0].children[0] as WidgetNode).widget_template_uuid).toBe('w1');
    });

    it('handles mixed layout and widget items in the same region', () => {
        const w1 = widget('w1', 'Promo');
        const twoCol = layout('Hero-Layout', [widget('w2', 'Left')], [widget('w3', 'Right')]);
        const w4 = widget('w4', 'Footer CTA');

        const result = buildFinalRegionsFromDraft([draftRegion('content', twoCol, w1, w4)]);

        expect(result[0].children).toHaveLength(3);
        expect((result[0].children[0] as LayoutNode).name).toBe('Hero-Layout');
        expect((result[0].children[1] as WidgetNode).name).toBe('Promo');
        expect((result[0].children[2] as WidgetNode).name).toBe('Footer CTA');
    });
});

// ── Source-to-draft helpers ───────────────────────────────────────────────────

describe('source draft seeding helpers', () => {
    it('builds stable staging ids for top-level and nested source items', () => {
        expect(buildSourceStagingId('content', 1)).toBe('content::1');
        expect(buildSourceStagingId('content', 1, 0, 2)).toBe('content::1::dz0::w2');
    });

    it('collects top-level source staging ids in source order', () => {
        const ids = collectSourceTopLevelStagingIds([
            region('header', widget('w1'), widget('w2')),
            region('content', layout('Two Col', [widget('w3')]), widget('w4')),
        ]);

        expect(ids).toEqual([
            'header::0',
            'header::1',
            'content::0',
            'content::1',
        ]);
    });

    it('adds all missing top-level source items to the destination draft without duplicating staged items', () => {
        const sourceRegions = [
            region(
                'content',
                widget('w1', 'Hero'),
                layout('Two Col', [widget('w2', 'Left')], [widget('w3', 'Right')]),
            ),
        ];

        const existingDraft: DraftRegion[] = [{
            regionName: 'content',
            items: [
                {
                    kind: 'widget',
                    draftId: nextDraftId(),
                    isNew: true,
                    sourceRegionName: 'content',
                    stagingId: 'content::0',
                    widget: widget('w1', 'Hero'),
                },
            ],
        }];

        const result = addAllSourceItemsToDraft(existingDraft, sourceRegions);
        const items = result[0].items;

        expect(items).toHaveLength(2);
        expect((items[0] as DraftWidget).stagingId).toBe('content::0');
        expect((items[1] as DraftLayout).stagingId).toBe('content::1');
        expect((items[1] as DraftLayout).dropzones[0].widgets[0].widget.widget_template_uuid).toBe('w2');
        expect((items[1] as DraftLayout).dropzones[0].widgets[0].stagingId).toBeUndefined();
    });
});

// ── duplicateDraftEntity ───────────────────────────────────────────────────────

describe('duplicateDraftEntity', () => {
    it('duplicates a top-level widget beside the original', () => {
        const regions = [draftRegion('content', widget('w1', 'Promo'))];

        const result = duplicateDraftEntity(regions, regions[0].items[0].draftId);

        expect(result[0].items).toHaveLength(2);
        expect(result[0].items[0]).not.toBe(result[0].items[1]);
        expect((result[0].items[1] as DraftWidget).widget.widget_template_uuid).toBe('w1');
        expect((result[0].items[1] as DraftWidget).isNew).toBe(true);
        expect((result[0].items[1] as DraftWidget).stagingId).toBeUndefined();
    });

    it('duplicates a layout with fresh nested ids and widgets', () => {
        const regions = [draftRegion('content', layout('Two Col', [widget('w1')], [widget('w2')]))];
        const original = regions[0].items[0] as DraftLayout;

        const result = duplicateDraftEntity(regions, original.draftId);
        const duplicated = result[0].items[1] as DraftLayout;

        expect(result[0].items).toHaveLength(2);
        expect(duplicated.draftId).not.toBe(original.draftId);
        expect(duplicated.dropzones).toHaveLength(2);
        expect(duplicated.dropzones[0].dropzoneId).not.toBe(original.dropzones[0].dropzoneId);
        expect(duplicated.dropzones[0].widgets[0].draftId).not.toBe(original.dropzones[0].widgets[0].draftId);
        expect(duplicated.dropzones[0].widgets[0].widget.widget_template_uuid).toBe('w1');
        expect(duplicated.isNew).toBe(true);
    });

    it('duplicates a nested layout widget within the same dropzone order', () => {
        const regions: DraftRegion[] = [{
            regionName: 'content',
            items: [
                {
                    kind: 'layout',
                    draftId: nextDraftId(),
                    isNew: false,
                    layoutTemplateUuid: 'lt-custom',
                    name: 'Layout',
                    configuration: {},
                    dropzones: [
                        {
                            dropzoneId: nextDraftId(),
                            configuration: {},
                            widgets: [
                                draftWidgetItem(widget('w1', 'First')),
                                draftWidgetItem(widget('w2', 'Second')),
                            ],
                        },
                    ],
                },
            ],
        }];

        const layoutItem = regions[0].items[0] as DraftLayout;
        const firstWidget = layoutItem.dropzones[0].widgets[0];

        const result = duplicateDraftEntity(regions, firstWidget.draftId);
        const widgets = ((result[0].items[0] as DraftLayout).dropzones[0].widgets);

        expect(widgets).toHaveLength(3);
        expect(widgets[0].widget.name).toBe('First');
        expect(widgets[1].widget.name).toBe('First');
        expect(widgets[1].draftId).not.toBe(widgets[0].draftId);
        expect(widgets[2].widget.name).toBe('Second');
    });
});

// ── normalizeRegions ──────────────────────────────────────────────────────────

describe('normalizeRegions', () => {
    it('adds missing type fields to widget children', () => {
        const result = normalizeRegions([{
            name: 'content',
            children: [{
                widget_template_uuid: 'w1',
                name: 'Banner',
                configuration: {},
            } as unknown as WidgetNode],
        }]);
        expect(result[0].children[0]).toMatchObject({ type: 'widget', widget_template_uuid: 'w1' });
    });

    it('adds missing type fields to layout children and their nested widgets', () => {
        const result = normalizeRegions([{
            name: 'content',
            children: [{
                layout_template_uuid: 'lt-hero',
                name: 'Hero Layout',
                configuration: {},
                dropzones: [{
                    configuration: {},
                    widgets: [{
                        widget_template_uuid: 'nested',
                        name: 'CTA',
                        configuration: {},
                    } as unknown as WidgetNode],
                }],
            } as unknown as LayoutNode],
        }]);
        expect(result[0].children[0]).toMatchObject({ type: 'layout' });
        expect((result[0].children[0] as LayoutNode).dropzones[0].widgets[0]).toMatchObject({ type: 'widget' });
    });

    it('is a no-op when type fields are already present', () => {
        const regions = [region('header', widget('w1'), widget('w2'))];
        const result = normalizeRegions(regions);
        expect(result[0].children[0]).toMatchObject({ type: 'widget', widget_template_uuid: 'w1' });
        expect(result[0].children[1]).toMatchObject({ type: 'widget', widget_template_uuid: 'w2' });
    });

    it('passes through empty regions unchanged', () => {
        expect(normalizeRegions([])).toEqual([]);
        expect(normalizeRegions([region('empty')])).toEqual([{ name: 'empty', children: [] }]);
    });
});

// ── smartMergeRegions ─────────────────────────────────────────────────────────

describe('smartMergeRegions', () => {
    it('replaces a destination widget whose template uuid matches an incoming widget', () => {
        // e1 and i1 share the same uuid — i1 should evict e1
        const existing = [region('header', widget('uuid-A', 'Old Banner'))];
        const incoming = [region('header', widget('uuid-A', 'New Banner'))];

        const result = smartMergeRegions(existing, incoming);

        expect(result[0].children).toHaveLength(1);
        expect((result[0].children[0] as WidgetNode).name).toBe('New Banner');
    });

    it('preserves destination widgets whose uuid is absent from the incoming set', () => {
        const existing = [region('header', widget('uuid-A'), widget('uuid-B'))];
        const incoming = [region('header', widget('uuid-A'))]; // uuid-B not in source

        const result = smartMergeRegions(existing, incoming);

        expect(result[0].children).toHaveLength(2);
        // uuid-B retained, uuid-A replaced (appears at end after retained items)
        expect((result[0].children[0] as WidgetNode).widget_template_uuid).toBe('uuid-B');
        expect((result[0].children[1] as WidgetNode).widget_template_uuid).toBe('uuid-A');
    });

    it('appends incoming regions not present in existing', () => {
        const existing = [region('header', widget('uuid-A'))];
        const incoming = [region('new-section', widget('uuid-B'))];

        const result = smartMergeRegions(existing, incoming);

        expect(result).toHaveLength(2);
        expect(result[1].name).toBe('new-section');
    });

    it('keeps existing regions that have no incoming counterpart', () => {
        const existing = [region('header', widget('uuid-A')), region('footer', widget('uuid-B'))];
        const incoming = [region('header', widget('uuid-C'))];

        const result = smartMergeRegions(existing, incoming);

        expect(result).toHaveLength(2);
        const footer = result.find(r => r.name === 'footer');
        expect(footer?.children).toHaveLength(1);
        expect((footer!.children[0] as WidgetNode).widget_template_uuid).toBe('uuid-B');
    });

    it('handles empty existing gracefully', () => {
        const result = smartMergeRegions([], [region('header', widget('uuid-A'))]);
        expect(result).toHaveLength(1);
        expect(result[0].name).toBe('header');
    });

    it('handles empty incoming gracefully', () => {
        const existing = [region('header', widget('uuid-A'))];
        const result = smartMergeRegions(existing, []);
        expect(result).toEqual(existing);
    });

    it('evicts stale layout by layout_template_uuid and appends the updated layout', () => {
        const oldLayout = layout('2-Col', [widget('w1')]);
        const newLayout: LayoutNode = {
            ...layout('2-Col', [widget('w1'), widget('w2')]),
            layout_template_uuid: `lt-2-Col`,
        };
        const existing = [region('content', oldLayout)];
        const incoming = [region('content', newLayout)];

        const result = smartMergeRegions(existing, incoming);

        expect(result[0].children).toHaveLength(1);
        expect((result[0].children[0] as LayoutNode).dropzones[0].widgets).toHaveLength(2);
    });

    it('does not mutate the original arrays', () => {
        const existing = [region('header', widget('uuid-A'))];
        const incoming = [region('header', widget('uuid-A', 'Updated'))];

        smartMergeRegions(existing, incoming);

        expect((existing[0].children[0] as WidgetNode).name).toBe('Widget');
    });
});

// ── mergeRegions ──────────────────────────────────────────────────────────────

describe('mergeRegions', () => {
    it('appends incoming widgets to matching existing regions', () => {
        const existing = [region('header', widget('e1'))];
        const incoming = [region('header', widget('i1'))];

        const result = mergeRegions(existing, incoming);

        expect(result).toHaveLength(1);
        expect(result[0].children).toHaveLength(2);
        expect((result[0].children[0] as WidgetNode).widget_template_uuid).toBe('e1');
        expect((result[0].children[1] as WidgetNode).widget_template_uuid).toBe('i1');
    });

    it('keeps existing regions that have no incoming counterpart', () => {
        const existing = [region('header', widget('e1')), region('footer', widget('e2'))];
        const incoming = [region('header', widget('i1'))];

        const result = mergeRegions(existing, incoming);

        expect(result).toHaveLength(2);
        expect(result.find(r => r.name === 'footer')?.children).toHaveLength(1);
    });

    it('appends new incoming regions that are not in existing', () => {
        const existing = [region('header', widget('e1'))];
        const incoming = [region('new-section', widget('i1'))];

        const result = mergeRegions(existing, incoming);

        expect(result).toHaveLength(2);
        expect(result.find(r => r.name === 'new-section')?.children).toHaveLength(1);
    });

    it('handles empty existing regions', () => {
        const result = mergeRegions([], [region('header', widget('i1'))]);
        expect(result).toHaveLength(1);
        expect(result[0].name).toBe('header');
    });

    it('handles empty incoming regions', () => {
        const existing = [region('header', widget('e1'))];
        const result = mergeRegions(existing, []);
        expect(result).toEqual(existing);
    });

    it('does not mutate the original arrays', () => {
        const existing = [region('header', widget('e1'))];
        const incoming = [region('header', widget('i1'))];

        mergeRegions(existing, incoming);

        expect(existing[0].children).toHaveLength(1);
    });

    it('merges incoming layout nodes into existing regions', () => {
        const twoCol = layout('2-Col', [widget('w1')]);
        const existing = [region('content', widget('e1'))];
        const incoming = [region('content', twoCol)];

        const result = mergeRegions(existing, incoming);

        expect(result[0].children).toHaveLength(2);
        expect((result[0].children[1] as LayoutNode).type).toBe('layout');
    });
});
