import { describe, expect, it } from 'vitest';
import { collectTemplateVariablesFromSchema } from '@/lib/template-authoring';
import {
    findActiveEachContext,
    getHandlebarsCompletionResult,
} from '@/src/client/components/shared/template-editor-autocomplete';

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
];

const variables = collectTemplateVariablesFromSchema(schema);
const snippets = [
    { icon: null as never, label: 'If', value: '{{#if heading}}\n{{/if}}', detail: 'if block' },
];

describe('template editor autocomplete', () => {
    it('tracks the innermost active each context', () => {
        const doc = [
            '{{#each slides}}',
            '  {{#each cards}}',
            '    {{title}}',
            '  {{/each}}',
            '  {{heading}}',
            '{{/each}}',
        ].join('\n');

        expect(findActiveEachContext(doc, doc.indexOf('{{title}}') + 2)).toBe('cards');
        expect(findActiveEachContext(doc, doc.indexOf('{{heading}}') + 2)).toBe('slides');
    });

    it('suggests current-loop fields and parent-scope variables inside array loops', () => {
        const doc = [
            '{{#each slides}}',
            '  {{',
            '{{/each}}',
        ].join('\n');

        const result = getHandlebarsCompletionResult({
            doc,
            pos: doc.indexOf('  {{') + 4,
            explicit: true,
            variables,
            snippets,
        });

        expect(result).not.toBeNull();
        expect(result?.options).toEqual(expect.arrayContaining([
            expect.objectContaining({ label: 'title', apply: '{{title}}', section: 'Current loop' }),
            expect.objectContaining({ label: 'heading', apply: '{{../heading}}', section: 'Parent scope' }),
        ]));
    });

    it('suggests this-dot completions for the current array item', () => {
        const doc = [
            '{{#each slides}}',
            '  {{this.',
            '{{/each}}',
        ].join('\n');

        const result = getHandlebarsCompletionResult({
            doc,
            pos: doc.indexOf('{{this.') + '{{this.'.length,
            explicit: true,
            variables,
            snippets,
        });

        expect(result?.options).toEqual(expect.arrayContaining([
            expect.objectContaining({ label: 'title', apply: '{{this.title}}' }),
        ]));
    });

    it('suggests full block closers when typing a closing tag', () => {
        const result = getHandlebarsCompletionResult({
            doc: '{{/',
            pos: 3,
            explicit: true,
            variables,
            snippets,
        });

        expect(result?.options).toEqual(expect.arrayContaining([
            expect.objectContaining({ label: '/if', apply: '{{/if}}' }),
            expect.objectContaining({ label: '/each', apply: '{{/each}}' }),
        ]));
    });
});
