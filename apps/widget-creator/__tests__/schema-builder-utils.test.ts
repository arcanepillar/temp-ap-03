import { describe, expect, it } from 'vitest';
import { FIELD_TYPES } from '@/src/client/components/schema-builder/types';
import {
    collectTemplateVariablesFromSchema,
    findSchemaFocusLocation,
    fromBcSchema,
    fromBcSchemaWithReport,
    getSchemaFocusKey,
    newHiddenSetting,
    toBcSchema,
} from '@/src/client/components/schema-builder/utils';

describe('schema builder utils', () => {
    it('lists every documented widget input type', () => {
        expect(FIELD_TYPES.map(type => type.type)).toEqual([
            'alignment',
            'boolean',
            'boxModel',
            'code',
            'color',
            'element',
            'imageManager',
            'input',
            'number',
            'productId',
            'productImage',
            'range',
            'regexInput',
            'select',
            'text',
            'typography',
            'visibility',
        ]);
    });

    it('round-trips tab, array, and hidden schema entries', () => {
        const schema = [
            {
                type: 'tab',
                label: 'Content',
                sections: [
                    {
                        type: 'section',
                        label: 'Copy',
                        settings: [
                            {
                                type: 'code',
                                label: 'HTML',
                                id: 'html',
                                default: '<p>Hello</p>',
                                typeMeta: { language: 'html' },
                                conditional: { field: 'toggle_html', operator: 'eq', value: true },
                            },
                            { type: 'boxModel', label: 'Padding', id: 'padding', default: { top: { value: '0', type: 'px' } } },
                        ],
                    },
                ],
            },
            {
                type: 'array',
                label: 'Slides',
                id: 'slides',
                defaultCount: 2,
                entryLabel: 'Slide',
                thumbnail: { type: 'image', valueKey: 'imageUrl.src' },
                schema: [
                    {
                        type: 'tab',
                        label: 'Slide',
                        sections: [
                            {
                                type: 'section',
                                label: 'Product',
                                settings: [
                                    { type: 'productId', label: 'Product', id: 'productId', typeMeta: { placeholder: 'Search by name or SKU' } },
                                    { type: 'productImage', label: 'Product image', id: 'productImage', typeMeta: { reference: 'productId' } },
                                ],
                            },
                        ],
                    },
                ],
            },
            {
                type: 'hidden',
                settings: [
                    { id: 'title', default: 'Sample title text' },
                    { id: 'enabled', default: true },
                ],
            },
        ];

        const builderSchema = fromBcSchema(schema);

        expect(builderSchema).not.toBeNull();
        expect(toBcSchema(builderSchema!)).toEqual(schema);
    });

    it('defaults new hidden settings to string mode and detects JSON defaults', () => {
        expect(newHiddenSetting()).toEqual(expect.objectContaining({
            id: '',
            default: '',
            defaultMode: 'string',
        }));

        const builderSchema = fromBcSchema([
            {
                type: 'hidden',
                settings: [
                    { id: 'title', default: 'Sample title text' },
                    { id: 'flags', default: { enabled: true } },
                    { id: 'count', default: 3 },
                ],
            },
        ]);

        expect(builderSchema).not.toBeNull();
        const hidden = builderSchema![0];

        expect(hidden.type).toBe('hidden');
        if (hidden.type !== 'hidden') throw new Error('Expected hidden schema item');

        expect(hidden.settings.map(setting => setting.defaultMode)).toEqual(['string', 'json', 'json']);
        expect(toBcSchema(builderSchema!)).toEqual([
            {
                type: 'hidden',
                settings: [
                    { id: 'title', default: 'Sample title text' },
                    { id: 'flags', default: { enabled: true } },
                    { id: 'count', default: 3 },
                ],
            },
        ]);
    });

    it('merges root tabs and same-id arrays without dropping sections', () => {
        const schema = [
            {
                type: 'tab',
                label: 'Content',
                sections: [
                    {
                        label: 'Copy',
                        settings: [{ type: 'text', label: 'Heading', id: 'heading' }],
                    },
                ],
            },
            {
                type: 'array',
                label: 'Slides',
                id: 'slides',
                defaultCount: 1,
                entryLabel: 'Slide',
                schema: [
                    {
                        type: 'tab',
                        label: 'Slide Content',
                        sections: [{ label: 'Image', settings: [{ type: 'imageManager', label: 'Image', id: 'image' }] }],
                    },
                    {
                        type: 'tab',
                        label: 'Slide Design',
                        sections: [{ label: 'Text', settings: [{ type: 'color', label: 'Color', id: 'color', default: '#000000' }] }],
                    },
                ],
            },
            {
                type: 'tab',
                label: 'Design',
                sections: [
                    {
                        label: 'Desktop Styles',
                        settings: [{ type: 'color', label: 'Background', id: 'backgroundColor', default: '#FFFFFF' }],
                    },
                    {
                        label: 'Mobile Styles',
                        settings: [{ type: 'number', label: 'Mobile Breakpoint', id: 'mobileBreakpoint', default: { value: 800, type: 'px' } }],
                    },
                ],
            },
            {
                type: 'array',
                label: 'Slides',
                id: 'slides',
                defaultCount: 1,
                entryLabel: 'Slide',
                schema: [{ type: 'tab', label: 'Slide Meta', sections: [{ label: 'Tracking', settings: [{ type: 'input', label: 'Tag', id: 'tag' }] }] }],
            },
            {
                type: 'tab',
                label: 'Meta Info',
                sections: [{ label: 'Meta Info for Analytics (Optional)', settings: [{ type: 'input', id: 'metaName', label: 'Name' }] }],
            },
            {
                type: 'hidden',
                settings: [{ id: 'title', default: 'Title' }],
            },
        ];

        const builderSchema = fromBcSchema(schema);

        expect(builderSchema).not.toBeNull();
        expect(toBcSchema(builderSchema!)).toEqual([
            {
                type: 'tab',
                label: 'Content',
                sections: [
                    {
                        type: 'section',
                        label: 'Copy',
                        settings: [{ type: 'text', label: 'Heading', id: 'heading' }],
                    },
                    {
                        type: 'section',
                        label: 'Design - Desktop Styles',
                        settings: [{ type: 'color', label: 'Background', id: 'backgroundColor', default: '#FFFFFF' }],
                    },
                    {
                        type: 'section',
                        label: 'Design - Mobile Styles',
                        settings: [{ type: 'number', label: 'Mobile Breakpoint', id: 'mobileBreakpoint', default: { value: 800, type: 'px' } }],
                    },
                    {
                        type: 'section',
                        label: 'Meta Info - Meta Info for Analytics (Optional)',
                        settings: [{ type: 'input', label: 'Name', id: 'metaName' }],
                    },
                ],
            },
            {
                type: 'array',
                label: 'Slides',
                id: 'slides',
                defaultCount: 1,
                entryLabel: 'Slide',
                schema: [
                    {
                        type: 'tab',
                        label: 'Slide Content',
                        sections: [
                            {
                                type: 'section',
                                label: 'Image',
                                settings: [{ type: 'imageManager', label: 'Image', id: 'image' }],
                            },
                            {
                                type: 'section',
                                label: 'Slide Design - Text',
                                settings: [{ type: 'color', label: 'Color', id: 'color', default: '#000000' }],
                            },
                            {
                                type: 'section',
                                label: 'Slide Meta - Tracking',
                                settings: [{ type: 'input', label: 'Tag', id: 'tag' }],
                            },
                        ],
                    },
                ],
            },
            schema[5],
        ]);
    });

    it('warns when an extra root array has a different id', () => {
        const parsed = fromBcSchemaWithReport([
            {
                type: 'array',
                label: 'Slides',
                id: 'slides',
                defaultCount: 1,
                entryLabel: 'Slide',
                schema: [{ type: 'tab', label: 'Slide', sections: [] }],
            },
            {
                type: 'array',
                label: 'Cards',
                id: 'cards',
                defaultCount: 1,
                entryLabel: 'Card',
                schema: [{ type: 'tab', label: 'Card', sections: [] }],
            },
        ]);

        expect(parsed).not.toBeNull();

        expect(parsed!.notices.map(notice => notice.message)).toContain('Skipped 1 extra root array because only one root array can be represented safely.');
        expect(toBcSchema(parsed!.items)).toHaveLength(1);
    });

    it('keeps complex BigCommerce field metadata while merging pasted tabs', () => {
        const schema = [
            {
                type: 'tab',
                label: 'Settings',
                sections: [
                    {
                        label: 'Settings',
                        settings: [
                            {
                                type: 'element',
                                label: 'Section Title',
                                id: 'title',
                                typeMeta: {
                                    controls: {
                                        advanced: {
                                            label: 'Section Title Configuration',
                                            settings: [
                                                { type: 'input', label: 'Title', id: 'sectionTitle', default: 'Why customers trust our products!' },
                                            ],
                                        },
                                    },
                                },
                            },
                        ],
                    },
                ],
            },
            {
                type: 'tab',
                label: 'Design',
                sections: [
                    {
                        label: 'Desktop Styles',
                        settings: [
                            {
                                type: 'typography',
                                label: 'Style',
                                id: 'titleTypography',
                                default: 'default',
                                typeMeta: {
                                    conditionalSettings: [
                                        {
                                            condition: 'custom',
                                            settings: [
                                                { type: 'color', id: 'color', label: 'Font Color', default: '#000000' },
                                            ],
                                        },
                                    ],
                                },
                            },
                            {
                                type: 'input',
                                label: 'Subtext (Simple)',
                                id: 'subtextSimple',
                                default: 'Simple text',
                                conditional: { key: 'valuePropSubtextContentType', operator: 'IN', value: ['simple'] },
                            },
                        ],
                    },
                ],
            },
        ];

        const builderSchema = fromBcSchema(schema);

        expect(builderSchema).not.toBeNull();
        expect(toBcSchema(builderSchema!)).toEqual([
            {
                type: 'tab',
                label: 'Settings',
                sections: [
                    {
                        type: 'section',
                        label: 'Settings',
                        settings: [schema[0].sections[0].settings[0]],
                    },
                    {
                        type: 'section',
                        label: 'Design - Desktop Styles',
                        settings: schema[1].sections[0].settings,
                    },
                ],
            },
        ]);
    });

    it('round-trips element advanced child inputs as editable nested fields', () => {
        const schema = [
            {
                type: 'tab',
                label: 'Content',
                sections: [
                    {
                        type: 'section',
                        label: 'Copy',
                        settings: [
                            {
                                type: 'element',
                                label: 'Subtext',
                                id: 'subtextContent',
                                typeMeta: {
                                    controls: {
                                        visibility: { default: 'show', mode: 'toggle' },
                                        advanced: {
                                            label: 'Subtext Configuration',
                                            layout: 'stack',
                                            settings: [
                                                {
                                                    type: 'select',
                                                    id: 'subtextType',
                                                    label: 'Subtext Type',
                                                    default: 'simple',
                                                    typeMeta: {
                                                        selectOptions: [
                                                            { label: 'Simple', value: 'simple' },
                                                            { label: 'HTML', value: 'html' },
                                                        ],
                                                    },
                                                },
                                                {
                                                    type: 'text',
                                                    id: 'subtextHtml',
                                                    label: 'Subtext HTML',
                                                    default: '<p>Hello</p>',
                                                    conditional: { key: 'subtextType', operator: 'IN', value: ['html'] },
                                                },
                                            ],
                                        },
                                        customControl: { enabled: true },
                                    },
                                },
                            },
                        ],
                    },
                ],
            },
        ];

        const builderSchema = fromBcSchema(schema);

        expect(builderSchema).not.toBeNull();
        expect(toBcSchema(builderSchema!)).toEqual(schema);
        expect(collectTemplateVariablesFromSchema(schema).map(({ id, scope, display }) => ({ id, scope, display }))).toEqual([
            { id: 'subtextType', scope: 'root', display: '{{subtextType}}' },
            { id: 'subtextHtml', scope: 'root', display: '{{subtextHtml}}' },
        ]);
        expect(findSchemaFocusLocation(builderSchema!, { id: 'subtextHtml', label: 'Subtext HTML', scope: 'root' })).toEqual(expect.objectContaining({
            focusKey: 'root:subtextContent',
        }));
    });

    it('emits array template variables as each-block snippets', () => {
        const variables = collectTemplateVariablesFromSchema([
            {
                type: 'tab',
                label: 'Content',
                sections: [
                    {
                        label: 'Copy',
                        settings: [{ type: 'text', label: 'Heading', id: 'heading' }],
                    },
                ],
            },
            {
                type: 'array',
                label: 'Slides',
                id: 'slides',
                defaultCount: 1,
                entryLabel: 'Slide',
                schema: [
                    {
                        type: 'tab',
                        label: 'Slide',
                        sections: [
                            {
                                label: 'Slide content',
                                settings: [{ type: 'text', label: 'Title', id: 'title' }],
                            },
                        ],
                    },
                ],
            },
        ]).map(({ arrayId, display, id, scope, template }) => ({ arrayId, display, id, scope, template }));

        expect(variables).toEqual([
            {
                arrayId: undefined,
                display: '{{heading}}',
                id: 'heading',
                scope: 'root',
                template: '{{heading}}',
            },
            {
                arrayId: 'slides',
                display: '{{#each slides}}',
                id: 'slides',
                scope: 'array',
                template: '{{#each slides}}\n{{/each}}',
            },
            {
                arrayId: 'slides',
                display: '{{#each slides}} {{title}} {{/each}}',
                id: 'title',
                scope: 'arrayField',
                template: '{{#each slides}}\n  {{title}}\n{{/each}}',
            },
        ]);
    });

    it('resolves schema focus keys and locations from semantic references', () => {
        const items = fromBcSchema([
            {
                type: 'tab',
                label: 'Content',
                sections: [
                    {
                        label: 'Copy',
                        settings: [{ type: 'text', label: 'Heading', id: 'heading' }],
                    },
                ],
            },
            {
                type: 'array',
                label: 'Slides',
                id: 'slides',
                defaultCount: 1,
                entryLabel: 'Slide',
                schema: [
                    {
                        type: 'tab',
                        label: 'Slide',
                        sections: [
                            {
                                label: 'Slide content',
                                settings: [{ type: 'text', label: 'Title', id: 'title' }],
                            },
                        ],
                    },
                ],
            },
            {
                type: 'hidden',
                settings: [{ id: 'tracking_id', default: 'abc123' }],
            },
        ]);

        expect(items).not.toBeNull();
        expect(getSchemaFocusKey({ id: 'heading', scope: 'root' })).toBe('root:heading');
        expect(getSchemaFocusKey({ id: 'slides', scope: 'array' })).toBe('array:slides');
        expect(getSchemaFocusKey({ id: 'title', scope: 'arrayField', arrayId: 'slides' })).toBe('arrayField:slides:title');
        expect(getSchemaFocusKey({ id: 'tracking_id', scope: 'hidden' })).toBe('hidden:tracking_id');

        expect(findSchemaFocusLocation(items!, { id: 'heading', label: 'Heading', scope: 'root' })).toEqual(expect.objectContaining({
            focusKey: 'root:heading',
            rootTabId: expect.any(String),
        }));
        expect(findSchemaFocusLocation(items!, { id: 'slides', label: 'Slides', scope: 'array' })).toEqual(expect.objectContaining({
            focusKey: 'array:slides',
        }));
        expect(findSchemaFocusLocation(items!, { id: 'title', label: 'Title', scope: 'arrayField', arrayId: 'slides' })).toEqual(expect.objectContaining({
            focusKey: 'arrayField:slides:title',
        }));
        expect(findSchemaFocusLocation(items!, { id: 'tracking_id', label: 'Tracking ID', scope: 'hidden' })).toEqual(expect.objectContaining({
            focusKey: 'hidden:tracking_id',
        }));
    });
});
