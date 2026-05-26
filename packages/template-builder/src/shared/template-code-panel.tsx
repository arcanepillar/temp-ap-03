'use client';

/**
 * TemplateCodePanel — the tabbed code editor panel in the template authoring UI.
 *
 * Renders four tab-switched editors (HTML, CSS, JS, and Storefront API Query) and
 * wires together: the snippet bar, variables panel, validation diagnostics, preview,
 * and change summary. Each editor is always mounted but toggled via CSS visibility
 * to preserve CodeMirror state when switching tabs.
 *
 * The `savedValues` prop enables the change summary by diffing the current state
 * against the last saved version without requiring a round-trip to the server.
 */
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { Badge } from '@arcane/ui';
import { Button } from '@arcane/ui';
import { Label } from '@arcane/ui';
import { CodeEditor, type CodeEditorHandle } from '@arcane/template-builder/code-editor';
import { TemplateVariables } from '../schema-builder/template-variables';
import {
    TemplateChangeSummaryPanel,
    TemplatePreview,
    TemplateSnippetBar,
    TemplateValidationPanel,
    getFirstArrayVariable,
    getFirstRootVariable,
    getTemplateSnippetDefinitions,
} from './template-authoring-tools';
import { cn } from '@arcane/ui';
import type {
    TemplateEditorDiagnostics,
    TemplateSchemaReference,
    TemplateValidationReport,
    TemplateVariable,
    getTemplateChangeSummary,
} from '../template-authoring';
import { stripOuterEditorWrapperTag } from './template-editor-utils';

type ChangeSummary = ReturnType<typeof getTemplateChangeSummary>;
type CodeTab = 'html' | 'css' | 'js';

interface Props {
    templateHtml: string;
    templateCss: string;
    templateJs: string;
    storefrontApiQuery: string;
    onTemplateHtmlChange: (value: string) => void;
    onTemplateCssChange: (value: string) => void;
    onTemplateJsChange: (value: string) => void;
    onStorefrontApiQueryChange: (value: string) => void;
    savedValues: {
        templateHtml: string;
        templateCss: string;
        templateJs: string;
        storefrontApiQuery: string;
    };
    templateVariables: TemplateVariable[];
    validationReport: TemplateValidationReport;
    editorDiagnostics: TemplateEditorDiagnostics;
    previewDoc: string;
    changeSummary: ChangeSummary;
    currentVersion?: number | null;
    lastSavedAt?: string | Date | null;
    queryHelpText?: ReactNode;
    onRequestSchemaFocus?: (reference: TemplateSchemaReference) => void;
    showValidation?: boolean;
    showVariables?: boolean;
    showSnippets?: boolean;
    showQuery?: boolean;
    showPreview?: boolean;
    showChangeSummary?: boolean;
}

const CODE_TABS: { id: CodeTab; label: string }[] = [
    { id: 'html', label: 'HTML' },
    { id: 'css', label: 'CSS' },
    { id: 'js', label: 'JS' },
];

export function TemplateCodePanel({
    templateHtml,
    templateCss,
    templateJs,
    storefrontApiQuery,
    onTemplateHtmlChange,
    onTemplateCssChange,
    onTemplateJsChange,
    onStorefrontApiQueryChange,
    savedValues,
    templateVariables,
    validationReport,
    editorDiagnostics,
    previewDoc,
    changeSummary,
    currentVersion,
    lastSavedAt,
    queryHelpText,
    onRequestSchemaFocus,
    showValidation = true,
    showVariables = true,
    showSnippets = true,
    showQuery = true,
    showPreview = true,
    showChangeSummary = true,
}: Props) {
    const htmlEditorRef = useRef<CodeEditorHandle>(null);
    const cssEditorRef = useRef<CodeEditorHandle>(null);
    const jsEditorRef = useRef<CodeEditorHandle>(null);
    const [activeTab, setActiveTab] = useState<CodeTab>('html');

    const rootVariable = useMemo(() => getFirstRootVariable(templateVariables), [templateVariables]);
    const arrayVariable = useMemo(() => getFirstArrayVariable(templateVariables), [templateVariables]);
    const snippetDefinitions = useMemo(() => getTemplateSnippetDefinitions(templateVariables), [templateVariables]);

    const activeEditor = useCallback(() => {
        if (activeTab === 'html') return htmlEditorRef.current;
        if (activeTab === 'css') return cssEditorRef.current;
        return jsEditorRef.current;
    }, [activeTab]);

    const insertIntoActiveEditor = useCallback((snippet: string) => {
        activeEditor()?.insertText(snippet);
    }, [activeEditor]);

    const wrapIf = () => htmlEditorRef.current?.wrapSelection(`{{#if ${rootVariable}}}\n`, '\n{{/if}}', '  ');
    const wrapUnless = () => htmlEditorRef.current?.wrapSelection(`{{#unless ${rootVariable}}}\n`, '\n{{/unless}}', '  ');
    const wrapEach = () => htmlEditorRef.current?.wrapSelection(`{{#each ${arrayVariable}}}\n`, '\n{{/each}}', '  ');
    const toggleComment = () => activeEditor()?.toggleComment();
    const duplicateLine = () => activeEditor()?.duplicateLine();
    const closeCurrentBlock = () => htmlEditorRef.current?.closeCurrentBlock();
    const previousIssue = () => activeEditor()?.navigateDiagnostic('previous');
    const nextIssue = () => activeEditor()?.navigateDiagnostic('next');

    const dirtyTabs = {
        html: templateHtml !== savedValues.templateHtml,
        css: templateCss !== savedValues.templateCss,
        js: templateJs !== savedValues.templateJs,
        query: storefrontApiQuery !== savedValues.storefrontApiQuery,
    };

    const activeDiagnosticCount = activeTab === 'html'
        ? editorDiagnostics.html.length
        : activeTab === 'css'
            ? editorDiagnostics.css.length
            : editorDiagnostics.js.length;

    const stripWrapperTags = () => {
        if (activeTab === 'css') {
            onTemplateCssChange(stripOuterEditorWrapperTag(templateCss, 'style'));
            return;
        }

        if (activeTab === 'js') {
            onTemplateJsChange(stripOuterEditorWrapperTag(templateJs, 'script'));
        }
    };

    const canStripWrapperTags = activeTab === 'css'
        ? stripOuterEditorWrapperTag(templateCss, 'style') !== templateCss
        : activeTab === 'js'
            ? stripOuterEditorWrapperTag(templateJs, 'script') !== templateJs
            : false;

    return (
        <div className="grid gap-6">
            {showValidation && (
                <TemplateValidationPanel report={validationReport} onRequestSchemaFocus={onRequestSchemaFocus} />
            )}

            <div className={cn(
                'grid gap-6',
                (showPreview || showChangeSummary) && 'xl:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.8fr)]',
            )}>
                <div className="min-w-0 flex flex-col gap-4">
                    {showVariables && (
                        <TemplateVariables
                            variables={templateVariables}
                            onInsert={insertIntoActiveEditor}
                            onLocate={onRequestSchemaFocus}
                        />
                    )}
                    {showSnippets && <TemplateSnippetBar variables={templateVariables} onInsert={insertIntoActiveEditor} />}

                    <div className="rounded-lg border border-border overflow-hidden">
                        <div className="flex flex-col gap-3 border-b border-border bg-muted/35 px-3 py-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1">
                                    {CODE_TABS.map((tab) => (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            onClick={() => setActiveTab(tab.id)}
                                            className={cn(
                                                'inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                                                activeTab === tab.id
                                                    ? 'bg-background text-foreground shadow-sm'
                                                    : 'text-muted-foreground hover:text-foreground',
                                            )}
                                        >
                                            {tab.label}
                                            {dirtyTabs[tab.id] && <span className="size-1.5 rounded-full bg-primary" />}
                                        </button>
                                    ))}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    {activeTab === 'html' && (
                                        <>
                                            <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={wrapIf}>
                                                Wrap If
                                            </Button>
                                            <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={wrapUnless}>
                                                Wrap Unless
                                            </Button>
                                            <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={wrapEach}>
                                                Wrap Each
                                            </Button>
                                            <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={closeCurrentBlock}>
                                                Close block
                                            </Button>
                                        </>
                                    )}
                                    {(activeTab === 'css' || activeTab === 'js') && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="h-7 px-2 text-xs"
                                            onClick={stripWrapperTags}
                                            disabled={!canStripWrapperTags}
                                        >
                                            Strip wrapper tags
                                        </Button>
                                    )}
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-7 px-2 text-xs"
                                        onClick={previousIssue}
                                        disabled={activeDiagnosticCount === 0}
                                    >
                                        Prev issue
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-7 px-2 text-xs"
                                        onClick={nextIssue}
                                        disabled={activeDiagnosticCount === 0}
                                    >
                                        Next issue
                                    </Button>
                                    <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={toggleComment}>
                                        Comment
                                    </Button>
                                    <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={duplicateLine}>
                                        Duplicate line
                                    </Button>
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                                <span>Persistent tabs keep cursor, undo history, and folds intact while you switch files.</span>
                                {activeTab === 'html' && (
                                    <Badge variant="outline" className="text-[10px]">
                                        Handlebars-aware autocomplete enabled
                                    </Badge>
                                )}
                            </div>
                        </div>

                        <div className="p-0">
                            <CodeEditor
                                ref={htmlEditorRef}
                                value={templateHtml}
                                onChange={onTemplateHtmlChange}
                                language="html"
                                rows={18}
                                placeholder="Handlebars HTML template…"
                                ariaLabel="Template HTML"
                                className="rounded-none border-0"
                                visible={activeTab === 'html'}
                                diagnostics={editorDiagnostics.html}
                                handlebarsContext={{
                                    variables: templateVariables,
                                    snippets: snippetDefinitions,
                                }}
                            />
                            <CodeEditor
                                ref={cssEditorRef}
                                value={templateCss}
                                onChange={onTemplateCssChange}
                                language="css"
                                rows={18}
                                placeholder="CSS styles only. The editor wraps them in <style> when sending to BigCommerce…"
                                ariaLabel="Template CSS"
                                className="rounded-none border-0 border-t border-border"
                                visible={activeTab === 'css'}
                                diagnostics={editorDiagnostics.css}
                            />
                            <CodeEditor
                                ref={jsEditorRef}
                                value={templateJs}
                                onChange={onTemplateJsChange}
                                language="javascript"
                                rows={18}
                                placeholder="JavaScript only. The editor wraps it in <script> when sending to BigCommerce…"
                                ariaLabel="Template JavaScript"
                                className="rounded-none border-0 border-t border-border"
                                visible={activeTab === 'js'}
                                diagnostics={editorDiagnostics.js}
                            />
                        </div>
                    </div>

                    {showQuery && (
                        <div className="grid gap-1.5">
                            <Label htmlFor="template-query">
                                Storefront API Query <span className="text-muted-foreground">(optional GraphQL)</span>
                                {dirtyTabs.query && <span className="ml-2 inline-block size-1.5 rounded-full bg-primary align-middle" />}
                            </Label>
                            <CodeEditor
                                id="template-query"
                                value={storefrontApiQuery}
                                onChange={onStorefrontApiQueryChange}
                                language="graphql"
                                rows={8}
                                placeholder="query { site { ... } }"
                                showLanguageBadge
                                diagnostics={editorDiagnostics.query}
                            />
                            {queryHelpText}
                        </div>
                    )}
                </div>

                {(showPreview || showChangeSummary) && (
                    <div className="min-w-0 flex flex-col gap-4 xl:sticky xl:top-4 self-start">
                        {showPreview && <TemplatePreview srcDoc={previewDoc} />}
                        {showChangeSummary && (
                            <TemplateChangeSummaryPanel
                                changes={changeSummary}
                                currentVersion={currentVersion}
                                lastSavedAt={lastSavedAt}
                            />
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
