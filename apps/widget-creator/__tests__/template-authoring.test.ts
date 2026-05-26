import { describe, expect, it } from 'vitest';
import {
    buildTemplatePreviewDocument,
    collectTemplateVariablesFromSchema,
    getTemplateEditorDiagnostics,
    validateTemplateAuthoringInput,
} from '@/lib/template-authoring';
import { formatTemplateVersion, nextTemplateVersion } from '@/lib/template-version';

describe('template authoring helpers', () => {
    it('collects array variables as each-block snippets', () => {
        const variables = collectTemplateVariablesFromSchema([
            {
                type: 'array',
                label: 'Slides',
                id: 'slides',
                schema: [
                    {
                        type: 'tab',
                        sections: [
                            {
                                settings: [{ type: 'text', label: 'Title', id: 'title' }],
                            },
                        ],
                    },
                ],
            },
        ]);

        expect(variables.map(({ display, scope, template }) => ({ display, scope, template }))).toEqual([
            {
                display: '{{#each slides}}',
                scope: 'array',
                template: '{{#each slides}}\n{{/each}}',
            },
            {
                display: '{{#each slides}} {{title}} {{/each}}',
                scope: 'arrayField',
                template: '{{#each slides}}\n  {{title}}\n{{/each}}',
            },
        ]);
    });

    it('treats element advanced settings as template variables', () => {
        const schema = [
            {
                type: 'tab',
                sections: [
                    {
                        settings: [
                            {
                                type: 'element',
                                label: 'Title',
                                id: 'titleContent',
                                typeMeta: {
                                    controls: {
                                        advanced: {
                                            label: 'Title Configuration',
                                            settings: [
                                                { type: 'input', label: 'Title', id: 'titleText', default: 'Hello' },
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
                type: 'array',
                label: 'Cards',
                id: 'cards',
                schema: [
                    {
                        type: 'tab',
                        sections: [
                            {
                                settings: [
                                    {
                                        type: 'element',
                                        label: 'Card',
                                        id: 'cardContent',
                                        typeMeta: {
                                            controls: {
                                                advanced: {
                                                    settings: [
                                                        { type: 'input', label: 'Card title', id: 'cardTitle', default: 'Card' },
                                                    ],
                                                },
                                            },
                                        },
                                    },
                                ],
                            },
                        ],
                    },
                ],
            },
        ];

        const variables = collectTemplateVariablesFromSchema(schema).map(({ id, scope, arrayId, display }) => ({ id, scope, arrayId, display }));

        expect(variables).toEqual([
            { id: 'titleText', scope: 'root', arrayId: undefined, display: '{{titleText}}' },
            { id: 'cards', scope: 'array', arrayId: 'cards', display: '{{#each cards}}' },
            { id: 'cardTitle', scope: 'arrayField', arrayId: 'cards', display: '{{#each cards}} {{cardTitle}} {{/each}}' },
        ]);

        const report = validateTemplateAuthoringInput({
            templateHtml: '{{titleText}}{{#each cards}}{{cardTitle}}{{/each}}',
            schema,
        });

        expect(report.warnings.map(warning => warning.code)).not.toContain('unknown-variable');
        expect(report.warnings.map(warning => warning.code)).not.toContain('unused-array-field');
    });

    it('reports hard validation errors and consistency warnings separately', () => {
        const report = validateTemplateAuthoringInput({
            templateHtml: '{{#each slides}}{{missing}}{{/if}}',
            schema: [
                {
                    type: 'tab',
                    sections: [{ settings: [{ type: 'text', label: 'Bad', id: 'bad-id' }] }],
                },
                {
                    type: 'array',
                    label: 'Slides',
                    id: 'slides',
                    schema: [{ type: 'tab', sections: [{ settings: [{ type: 'text', label: 'Title', id: 'title' }] }] }],
                },
            ],
        });

        expect(report.errors.map(error => error.code)).toEqual(expect.arrayContaining([
            'invalid-schema-id',
            'mismatched-handlebars-block',
        ]));
        expect(report.warnings.map(warning => warning.code)).toEqual(expect.arrayContaining([
            'unknown-variable',
            'unused-array-field',
        ]));
        expect(report.warnings.find((warning) => warning.code === 'unused-array-field')?.schemaReference).toEqual(expect.objectContaining({
            id: 'title',
            scope: 'arrayField',
            arrayId: 'slides',
        }));
    });

    it('surfaces editor-targeted diagnostics for wrappers and handlebars issues', () => {
        const report = validateTemplateAuthoringInput({
            templateHtml: '{{#if heading}}',
            templateCss: '<style>.banner { color: red; }</style>',
            templateJs: '<script>console.log("x")</script>',
            schema: [
                {
                    type: 'tab',
                    sections: [{ settings: [{ type: 'text', label: 'Heading', id: 'heading' }] }],
                },
            ],
        });

        const diagnostics = getTemplateEditorDiagnostics(report);

        expect(diagnostics.html.map((diagnostic) => diagnostic.message)).toEqual(expect.arrayContaining([
            'Missing closing block for "{{#if}}".',
        ]));
        expect(diagnostics.css.map((diagnostic) => diagnostic.message)).toEqual(expect.arrayContaining([
            'CSS should not include <style> tags. The editor wraps CSS automatically.',
        ]));
        expect(diagnostics.js.map((diagnostic) => diagnostic.message)).toEqual(expect.arrayContaining([
            'JavaScript should not include <script> tags. The editor wraps JS automatically.',
        ]));
    });

    it('renders unless blocks in the sandbox preview', () => {
        const previewDoc = buildTemplatePreviewDocument({
            templateHtml: '{{#unless enabled}}Fallback{{/unless}}{{#if enabled}}Visible{{/if}}',
            schema: [
                {
                    type: 'tab',
                    sections: [{ settings: [{ type: 'boolean', label: 'Enabled', id: 'enabled', default: false }] }],
                },
            ],
        });

        expect(previewDoc).toContain('Fallback');
        expect(previewDoc).not.toContain('Visible');
    });

    it('renders else branches in the sandbox preview', () => {
        const previewDoc = buildTemplatePreviewDocument({
            templateHtml: '{{#if enabled}}Visible{{else}}Fallback{{/if}}{{#unless enabled}}Hidden{{else}}Shown{{/unless}}',
            schema: [
                {
                    type: 'tab',
                    sections: [{ settings: [{ type: 'boolean', label: 'Enabled', id: 'enabled', default: false }] }],
                },
            ],
        });

        expect(previewDoc).toContain('Fallback');
        expect(previewDoc).toContain('Hidden');
        expect(previewDoc).not.toContain('Visible');
        expect(previewDoc).not.toContain('Shown');
    });

    it('formats and increments template versions by .01', () => {
        expect(nextTemplateVersion(1)).toBe(1.01);
        expect(formatTemplateVersion(1.01)).toBe('1.01');
    });
});
