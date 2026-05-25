import { describe, expect, it } from 'vitest';
import { getCloseCurrentBlockSnippet, stripOuterEditorWrapperTag } from '@/src/client/components/shared/template-editor-utils';

describe('template editor utils', () => {
    it('finds the innermost unmatched handlebars block close tag', () => {
        const nested = '{{#if heading}}{{#each slides}}';
        const conditional = '{{#if heading}}';

        expect(getCloseCurrentBlockSnippet(nested, nested.length)).toBe('{{/each}}');
        expect(getCloseCurrentBlockSnippet(conditional, conditional.length)).toBe('{{/if}}');
    });

    it('returns null when there is no open block to close', () => {
        expect(getCloseCurrentBlockSnippet('<section>{{heading}}</section>')).toBeNull();
    });

    it('strips outer style and script wrappers without touching inner content', () => {
        expect(stripOuterEditorWrapperTag('<style>.banner { color: red; }</style>', 'style')).toBe('.banner { color: red; }');
        expect(stripOuterEditorWrapperTag('<script>console.log("x");</script>', 'script')).toBe('console.log("x");');
        expect(stripOuterEditorWrapperTag('.banner { color: red; }', 'style')).toBe('.banner { color: red; }');
    });
});
