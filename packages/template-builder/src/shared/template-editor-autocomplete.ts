/**
 * @module template-editor-autocomplete
 * CodeMirror autocomplete engine for Handlebars template expressions.
 *
 * `getHandlebarsCompletionResult` is the entry point: given the current document
 * text, cursor position, and the schema's variable list, it returns a CodeMirror
 * `CompletionResult` (or `null` when no completions apply).
 *
 * The engine is context-aware: it inspects the token before the cursor to determine
 * which kind of completion is appropriate — variable reference, block opening/closing,
 * `../` parent scope escape, `this.` current-item access, or generic mixed options.
 *
 * `findActiveEachContext` tracks the Handlebars `{{#each}}` stack so completions
 * inside an array loop offer the array's fields rather than root-level variables.
 */
import type { Completion } from '@codemirror/autocomplete';
import type { TemplateVariable } from '../template-authoring';
import type { TemplateSnippetDefinition } from './template-authoring-tools';

export interface HandlebarsCompletionResult {
    from: number;
    options: Completion[];
    validFor: RegExp;
}

interface CompletionArgs {
    doc: string;
    pos: number;
    explicit: boolean;
    variables: TemplateVariable[];
    snippets: TemplateSnippetDefinition[];
}

const TOKEN_RE = /{{{?[^{}]*$/;
const IDENTIFIER_PART_RE = /^[A-Za-z0-9_./-]*$/;
const BLOCK_CLOSE_OPTIONS: Completion[] = [
    {
        label: '/if',
        apply: '{{/if}}',
        detail: 'Close an if block',
        type: 'keyword',
        section: 'Blocks',
    },
    {
        label: '/unless',
        apply: '{{/unless}}',
        detail: 'Close an unless block',
        type: 'keyword',
        section: 'Blocks',
    },
    {
        label: '/each',
        apply: '{{/each}}',
        detail: 'Close an each block',
        type: 'keyword',
        section: 'Blocks',
    },
];

/**
 * Returns the innermost active `{{#each}}` array ID at the given cursor position.
 *
 * Scans the document text up to `pos` tracking a stack of open array loops.
 * Returns the array ID of the innermost unclosed `{{#each}}`, or `undefined`
 * when the cursor is not inside any array loop.
 */
export function findActiveEachContext(doc: string, pos: number) {
    const stack: string[] = [];
    const tagRe = /{{{?\s*([#/])?\s*([A-Za-z_][A-Za-z0-9_.-]*)[^}]*}?}}/g;
    const source = doc.slice(0, pos);
    let match: RegExpExecArray | null;

    while ((match = tagRe.exec(source))) {
        const marker = match[1];
        const name = match[2];
        const tag = match[0];

        if (marker === '#' && name === 'each') {
            const arrayMatch = tag.match(/^{{{?\s*#each\s+([A-Za-z_][A-Za-z0-9_]*)\b/);
            if (arrayMatch) stack.push(arrayMatch[1]);
            continue;
        }

        if (marker === '/' && name === 'each') {
            stack.pop();
        }
    }

    return stack.at(-1);
}

/**
 * Returns a CodeMirror `CompletionResult` for Handlebars expressions at the cursor.
 *
 * Context-specific completion modes:
 * - `{{#if ` / `{{#unless ` → complete with root variable names.
 * - `{{#each ` → complete with array variable names.
 * - `{{../` → complete with root variables (parent scope escape).
 * - `{{this.` → complete with fields of the innermost active array.
 * - `{{/` → close-block completions (`{{/if}}`, `{{/each}}`, `{{/unless}}`).
 * - `{{else` → `{{else}}` keyword.
 * - Generic `{{` → all of the above combined with snippets.
 *
 * Returns `null` when there is no open `{{` token and `explicit` is `false`
 * (i.e. do not show completions on arbitrary keystrokes).
 */
export function getHandlebarsCompletionResult({
    doc,
    pos,
    explicit,
    variables,
    snippets,
}: CompletionArgs): HandlebarsCompletionResult | null {
    const before = doc.slice(0, pos);
    const tokenMatch = before.match(TOKEN_RE);
    if (!tokenMatch && !explicit) return null;

    const token = tokenMatch?.[0] ?? '{{';
    const from = tokenMatch ? pos - token.length : pos;
    const activeArrayId = findActiveEachContext(doc, pos);
    const rootVariables = variables.filter(variable => variable.scope === 'root' || variable.scope === 'hidden');
    const arrayVariables = variables.filter(variable => variable.scope === 'array');
    const currentArrayFields = activeArrayId
        ? variables.filter(variable => variable.scope === 'arrayField' && variable.arrayId === activeArrayId)
        : [];

    if (!explicit && !token.startsWith('{{')) return null;
    if (!IDENTIFIER_PART_RE.test(token.replace(/^{{{?/, '').replace(/^#(?:if|unless|each)\s+/, '').replace(/^\/?/, '').replace(/^this\./, '').replace(/^\.\.\//, ''))) {
        return null;
    }

    if (token.startsWith('{{#if ') || token.startsWith('{{#unless ')) {
        const block = token.startsWith('{{#if ') ? '#if' : '#unless';
        return {
            from,
            options: rootVariables.map(variable => ({
                label: variable.id,
                apply: `{{${block} ${variable.id}}}`,
                detail: `${variable.scope}: ${variable.label}`,
                type: 'variable',
                section: 'Variables',
            })),
            validFor: /^{{#(?:if|unless)\s+[A-Za-z0-9_./-]*$/,
        };
    }

    if (token.startsWith('{{#each ')) {
        return {
            from,
            options: arrayVariables.map(variable => ({
                label: variable.id,
                apply: `{{#each ${variable.id}}}`,
                detail: variable.label,
                type: 'namespace',
                section: 'Array loops',
            })),
            validFor: /^{{#each\s+[A-Za-z0-9_./-]*$/,
        };
    }

    if (token.startsWith('{{../')) {
        return {
            from,
            options: rootVariables.map(variable => ({
                label: variable.id,
                apply: `{{../${variable.id}}}`,
                detail: `${variable.scope}: ${variable.label}`,
                type: 'variable',
                section: 'Parent scope',
            })),
            validFor: /^{{\.\.\/[A-Za-z0-9_./-]*$/,
        };
    }

    if (token.startsWith('{{this.')) {
        return {
            from,
            options: currentArrayFields.map(variable => ({
                label: variable.id,
                apply: `{{this.${variable.id}}}`,
                detail: variable.label,
                type: 'property',
                section: 'Current loop',
            })),
            validFor: /^{{this\.[A-Za-z0-9_./-]*$/,
        };
    }

    if (token.startsWith('{{/')) {
        return {
            from,
            options: BLOCK_CLOSE_OPTIONS,
            validFor: /^{{\/[A-Za-z0-9_./-]*$/,
        };
    }

    if (token === '{{else' || token === '{{else}') {
        return {
            from,
            options: [{
                label: 'else',
                apply: '{{else}}',
                detail: 'Alternate branch for if/unless blocks',
                type: 'keyword',
                section: 'Blocks',
            }],
            validFor: /^{{else}?$/,
        };
    }

    const genericOptions: Completion[] = [
        {
            label: 'else',
            apply: '{{else}}',
            detail: 'Alternate branch for if/unless blocks',
            type: 'keyword',
            section: 'Blocks',
        },
        ...snippets.map(snippet => ({
            label: snippet.label,
            apply: snippet.value,
            detail: snippet.detail,
            type: 'keyword',
            section: 'Snippets',
        })),
        ...rootVariables.map(variable => ({
            label: variable.id,
            apply: activeArrayId ? `{{../${variable.id}}}` : `{{${variable.id}}}`,
            detail: `${variable.scope}: ${variable.label}`,
            type: 'variable',
            section: activeArrayId ? 'Parent scope' : 'Variables',
        })),
        ...arrayVariables.map(variable => ({
            label: variable.id,
            apply: `{{#each ${variable.id}}}\n{{/each}}`,
            detail: variable.label,
            type: 'namespace',
            section: 'Array loops',
        })),
        ...currentArrayFields.map(variable => ({
            label: variable.id,
            apply: `{{${variable.id}}}`,
            detail: variable.label,
            type: 'property',
            section: 'Current loop',
        })),
        ...BLOCK_CLOSE_OPTIONS,
    ];

    return {
        from,
        options: genericOptions,
        validFor: /^{{{?[#/!A-Za-z0-9_./-]*$/,
    };
}
