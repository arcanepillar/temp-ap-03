// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TemplateCodePanel } from '@/src/client/components/shared/template-code-panel';
import type {
    TemplateEditorDiagnostics,
    TemplateValidationReport,
    TemplateVariable,
} from '@/lib/template-authoring';

interface MockCodeEditorProps {
    language: string;
    visible?: boolean;
    placeholder?: string;
}

const editorCalls = {
    comment: [] as string[],
    duplicate: [] as string[],
    navigate: [] as Array<{ language: string; direction: 'next' | 'previous' }>,
    closeBlock: [] as string[],
    wrap: [] as Array<{ language: string; before: string; after: string; fallback?: string }>,
};

vi.mock('sonner', () => ({
    toast: {
        success: vi.fn(),
        error: vi.fn(),
    },
}));

vi.mock('@arcane/template-builder/code-editor', async () => {
    const ReactModule = await import('react');

    const MockCodeEditor = ReactModule.forwardRef(function MockCodeEditor(props: MockCodeEditorProps, ref) {
        ReactModule.useImperativeHandle(ref, () => ({
            focus: vi.fn(),
            insertText: vi.fn(),
            wrapSelection: (before: string, after: string, fallback?: string) => {
                editorCalls.wrap.push({ language: props.language, before, after, fallback });
            },
            toggleComment: () => {
                editorCalls.comment.push(props.language);
            },
            duplicateLine: () => {
                editorCalls.duplicate.push(props.language);
            },
            navigateDiagnostic: (direction: 'next' | 'previous') => {
                editorCalls.navigate.push({ language: props.language, direction });
            },
            closeCurrentBlock: () => {
                editorCalls.closeBlock.push(props.language);
            },
        }));

        return (
            <div
                data-testid={`editor-${props.language}`}
                data-visible={String(props.visible ?? true)}
            >
                {props.placeholder}
            </div>
        );
    });

    return {
        CodeEditor: MockCodeEditor,
    };
});

const variables: TemplateVariable[] = [
    {
        _id: 'root-heading',
        id: 'heading',
        label: 'Heading',
        type: 'text',
        display: '{{heading}}',
        template: '{{heading}}',
        scope: 'root',
    },
    {
        _id: 'array-slides',
        id: 'slides',
        label: 'Slides',
        type: 'array',
        display: '{{#each slides}}',
        template: '{{#each slides}}\n{{/each}}',
        scope: 'array',
        arrayId: 'slides',
        arrayLabel: 'Slides',
    },
    {
        _id: 'array-title',
        id: 'title',
        label: 'Title',
        type: 'text',
        display: '{{#each slides}} {{title}} {{/each}}',
        template: '{{#each slides}}\n  {{title}}\n{{/each}}',
        scope: 'arrayField',
        arrayId: 'slides',
        arrayLabel: 'Slides',
    },
];

const validationReport: TemplateValidationReport = {
    errors: [],
    warnings: [],
};

const diagnostics: TemplateEditorDiagnostics = {
    html: [],
    css: [],
    js: [],
    query: [],
};

describe('TemplateCodePanel', () => {
    beforeEach(() => {
        editorCalls.comment = [];
        editorCalls.duplicate = [];
        editorCalls.navigate = [];
        editorCalls.closeBlock = [];
        editorCalls.wrap = [];
    });

    afterEach(() => {
        cleanup();
    });

    it('keeps all code editors mounted and only toggles visibility by tab', () => {
        render(
            <TemplateCodePanel
                templateHtml="<section>{{heading}}</section>"
                templateCss=".banner { color: red; }"
                templateJs="console.log('x');"
                storefrontApiQuery="query { site { settings { storeName } } }"
                onTemplateHtmlChange={vi.fn()}
                onTemplateCssChange={vi.fn()}
                onTemplateJsChange={vi.fn()}
                onStorefrontApiQueryChange={vi.fn()}
                savedValues={{
                    templateHtml: '',
                    templateCss: '',
                    templateJs: '',
                    storefrontApiQuery: '',
                }}
                templateVariables={variables}
                validationReport={validationReport}
                editorDiagnostics={diagnostics}
                previewDoc="<html><body>preview</body></html>"
                changeSummary={[]}
            />,
        );

        expect(screen.getByTestId('editor-html')).toHaveAttribute('data-visible', 'true');
        expect(screen.getByTestId('editor-css')).toHaveAttribute('data-visible', 'false');
        expect(screen.getByTestId('editor-javascript')).toHaveAttribute('data-visible', 'false');

        fireEvent.click(screen.getByRole('button', { name: 'CSS' }));
        expect(screen.getByTestId('editor-html')).toHaveAttribute('data-visible', 'false');
        expect(screen.getByTestId('editor-css')).toHaveAttribute('data-visible', 'true');

        fireEvent.click(screen.getByRole('button', { name: 'JS' }));
        expect(screen.getByTestId('editor-javascript')).toHaveAttribute('data-visible', 'true');
    });

    it('routes comment and duplicate actions to the active editor instance', () => {
        render(
            <TemplateCodePanel
                templateHtml="<section>{{heading}}</section>"
                templateCss=".banner { color: red; }"
                templateJs="console.log('x');"
                storefrontApiQuery=""
                onTemplateHtmlChange={vi.fn()}
                onTemplateCssChange={vi.fn()}
                onTemplateJsChange={vi.fn()}
                onStorefrontApiQueryChange={vi.fn()}
                savedValues={{
                    templateHtml: '',
                    templateCss: '',
                    templateJs: '',
                    storefrontApiQuery: '',
                }}
                templateVariables={variables}
                validationReport={validationReport}
                editorDiagnostics={diagnostics}
                previewDoc="<html><body>preview</body></html>"
                changeSummary={[]}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
        fireEvent.click(screen.getByRole('button', { name: 'Duplicate line' }));
        fireEvent.click(screen.getByRole('button', { name: 'CSS' }));
        fireEvent.click(screen.getByRole('button', { name: 'Comment' }));

        expect(editorCalls.comment).toEqual(['html', 'css']);
        expect(editorCalls.duplicate).toEqual(['html']);
    });

    it('routes diagnostic navigation and close-block actions to the active editor', () => {
        render(
            <TemplateCodePanel
                templateHtml="<section>{{heading}}</section>"
                templateCss=".banner { color: red; }"
                templateJs="console.log('x');"
                storefrontApiQuery=""
                onTemplateHtmlChange={vi.fn()}
                onTemplateCssChange={vi.fn()}
                onTemplateJsChange={vi.fn()}
                onStorefrontApiQueryChange={vi.fn()}
                savedValues={{
                    templateHtml: '',
                    templateCss: '',
                    templateJs: '',
                    storefrontApiQuery: '',
                }}
                templateVariables={variables}
                validationReport={validationReport}
                editorDiagnostics={{
                    html: [{ from: 0, to: 5, severity: 'warning', message: 'Warn', source: 'template' }],
                    css: [],
                    js: [],
                    query: [],
                }}
                previewDoc="<html><body>preview</body></html>"
                changeSummary={[]}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Prev issue' }));
        fireEvent.click(screen.getByRole('button', { name: 'Next issue' }));
        fireEvent.click(screen.getByRole('button', { name: 'Close block' }));

        expect(editorCalls.navigate).toEqual([
            { language: 'html', direction: 'previous' },
            { language: 'html', direction: 'next' },
        ]);
        expect(editorCalls.closeBlock).toEqual(['html']);
    });

    it('strips outer wrapper tags in css and js tabs', () => {
        const onTemplateCssChange = vi.fn();
        const onTemplateJsChange = vi.fn();

        render(
            <TemplateCodePanel
                templateHtml="<section>{{heading}}</section>"
                templateCss="<style>.banner { color: red; }</style>"
                templateJs="<script>console.log('x');</script>"
                storefrontApiQuery=""
                onTemplateHtmlChange={vi.fn()}
                onTemplateCssChange={onTemplateCssChange}
                onTemplateJsChange={onTemplateJsChange}
                onStorefrontApiQueryChange={vi.fn()}
                savedValues={{
                    templateHtml: '',
                    templateCss: '',
                    templateJs: '',
                    storefrontApiQuery: '',
                }}
                templateVariables={variables}
                validationReport={validationReport}
                editorDiagnostics={diagnostics}
                previewDoc="<html><body>preview</body></html>"
                changeSummary={[]}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'CSS' }));
        fireEvent.click(screen.getByRole('button', { name: 'Strip wrapper tags' }));
        fireEvent.click(screen.getByRole('button', { name: 'JS' }));
        fireEvent.click(screen.getByRole('button', { name: 'Strip wrapper tags' }));

        expect(onTemplateCssChange).toHaveBeenCalledWith('.banner { color: red; }');
        expect(onTemplateJsChange).toHaveBeenCalledWith("console.log('x');");
    });

    it('uses the html editor handle for wrap commands and renders shared help content', () => {
        render(
            <TemplateCodePanel
                templateHtml="<section>{{heading}}</section>"
                templateCss=".banner { color: red; }"
                templateJs="console.log('x');"
                storefrontApiQuery=""
                onTemplateHtmlChange={vi.fn()}
                onTemplateCssChange={vi.fn()}
                onTemplateJsChange={vi.fn()}
                onStorefrontApiQueryChange={vi.fn()}
                savedValues={{
                    templateHtml: '<section>{{heading}}</section>',
                    templateCss: '.banner { color: red; }',
                    templateJs: "console.log('x');",
                    storefrontApiQuery: '',
                }}
                templateVariables={variables}
                validationReport={validationReport}
                editorDiagnostics={diagnostics}
                previewDoc="<html><body>preview</body></html>"
                changeSummary={[{ key: 'templateHtml', label: 'HTML', beforeLines: 1, afterLines: 2 }]}
                lastSavedAt="2026-04-23T12:00:00.000Z"
                queryHelpText={<p>Query help</p>}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Wrap If' }));
        fireEvent.click(screen.getByRole('button', { name: 'Wrap Unless' }));
        fireEvent.click(screen.getByRole('button', { name: 'Wrap Each' }));

        expect(editorCalls.wrap).toEqual([
            expect.objectContaining({ language: 'html', before: '{{#if heading}}\n', after: '\n{{/if}}' }),
            expect.objectContaining({ language: 'html', before: '{{#unless heading}}\n', after: '\n{{/unless}}' }),
            expect.objectContaining({ language: 'html', before: '{{#each slides}}\n', after: '\n{{/each}}' }),
        ]);
        expect(screen.getByText('Query help')).toBeInTheDocument();
        expect(screen.getByText('Schema and template references look consistent.')).toBeInTheDocument();
        expect(screen.getByText('HTML: 1 to 2 lines')).toBeInTheDocument();
    });

    it('forwards schema locate actions from variables and validation issues', () => {
        const onRequestSchemaFocus = vi.fn();

        render(
            <TemplateCodePanel
                templateHtml="<section>{{heading}}</section>"
                templateCss=""
                templateJs=""
                storefrontApiQuery=""
                onTemplateHtmlChange={vi.fn()}
                onTemplateCssChange={vi.fn()}
                onTemplateJsChange={vi.fn()}
                onStorefrontApiQueryChange={vi.fn()}
                savedValues={{
                    templateHtml: '',
                    templateCss: '',
                    templateJs: '',
                    storefrontApiQuery: '',
                }}
                templateVariables={variables}
                validationReport={{
                    errors: [],
                    warnings: [{
                        code: 'unused-variable',
                        message: 'Variable "heading" exists in schema but is not used in HTML.',
                        schemaReference: {
                            id: 'heading',
                            label: 'Heading',
                            scope: 'root',
                            path: 'tab 1, section 1, field "Heading"',
                        },
                    }],
                }}
                editorDiagnostics={diagnostics}
                previewDoc="<html><body>preview</body></html>"
                changeSummary={[]}
                onRequestSchemaFocus={onRequestSchemaFocus}
            />,
        );

        fireEvent.click(screen.getAllByRole('button', { name: /Find .* in schema/i })[0]);
        fireEvent.click(screen.getByRole('button', { name: 'Find in schema' }));

        expect(onRequestSchemaFocus).toHaveBeenCalledWith(expect.objectContaining({
            id: 'heading',
            scope: 'root',
        }));
    });
});
