'use client';

/**
 * CodeEditor — a multi-language CodeMirror editor for the template authoring UI.
 *
 * Wraps `@uiw/react-codemirror` with:
 * - Language support for HTML, CSS, JavaScript, and GraphQL.
 * - Handlebars autocomplete backed by the schema's variable list (HTML mode only).
 * - Lint gutter displaying validation diagnostics passed in as props.
 * - `CodeEditorHandle` ref API for imperative operations: focus, insert text,
 *   wrap selection, toggle comment, duplicate line, navigate diagnostics, and
 *   close the current Handlebars block.
 *
 * The `visible` prop controls CSS visibility rather than mounting/unmounting so
 * CodeMirror state (cursor position, scroll offset) is preserved when switching
 * between editor tabs.
 */
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { autocompletion, type CompletionContext } from '@codemirror/autocomplete';
import { copyLineDown, toggleComment } from '@codemirror/commands';
import { css } from '@codemirror/lang-css';
import { html, htmlLanguage } from '@codemirror/lang-html';
import { javascript } from '@codemirror/lang-javascript';
import { indentUnit, StreamLanguage, type StringStream } from '@codemirror/language';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView, Decoration, MatchDecorator, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { lintGutter, nextDiagnostic, previousDiagnostic, setDiagnostics, type Diagnostic } from '@codemirror/lint';
import { cn } from '@arcane/ui';
import type { TemplateVariable, TemplateEditorDiagnostic } from '../template-authoring';
import type { TemplateSnippetDefinition } from './template-authoring-tools';
import { getHandlebarsCompletionResult } from './template-editor-autocomplete';
import { getCloseCurrentBlockSnippet } from './template-editor-utils';

type CodeLanguage = 'html' | 'css' | 'javascript' | 'graphql';

interface CodeEditorProps {
    id?: string;
    value: string;
    onChange: (value: string) => void;
    language: CodeLanguage;
    rows?: number;
    placeholder?: string;
    className?: string;
    ariaLabel?: string;
    showLanguageBadge?: boolean;
    visible?: boolean;
    diagnostics?: TemplateEditorDiagnostic[];
    handlebarsContext?: {
        variables: TemplateVariable[];
        snippets: TemplateSnippetDefinition[];
    };
}

export interface CodeEditorHandle {
    focus: () => void;
    insertText: (text: string) => void;
    wrapSelection: (before: string, after: string, fallbackText?: string) => void;
    toggleComment: () => void;
    duplicateLine: () => void;
    navigateDiagnostic: (direction: 'next' | 'previous') => void;
    closeCurrentBlock: () => void;
}

const LANGUAGE_LABELS: Record<CodeLanguage, string> = {
    css: 'CSS',
    graphql: 'GraphQL',
    html: 'HTML',
    javascript: 'JS',
};

const graphqlLanguage = StreamLanguage.define({
    name: 'graphql',
    token(stream: StringStream) {
        if (stream.eatSpace()) return null;
        if (stream.match(/#[^\n]*/)) return 'comment';
        if (stream.match(/"(?:[^"\\]|\\.)*"/)) return 'string';
        if (stream.match(/\$[A-Za-z_][A-Za-z0-9_]*/)) return 'variableName';
        if (stream.match(/\b(?:directive|enum|extend|fragment|implements|input|interface|mutation|on|query|scalar|schema|subscription|type|union)\b/)) {
            return 'keyword';
        }
        if (stream.match(/\b(?:false|null|true)\b/)) return 'atom';
        if (stream.match(/\b\d+(?:\.\d+)?\b/)) return 'number';
        if (stream.match(/[A-Za-z_][A-Za-z0-9_]*/)) return 'propertyName';

        stream.next();
        return null;
    },
    languageData: {
        closeBrackets: { brackets: ['(', '[', '{', '"'] },
        commentTokens: { line: '#' },
        indentOnInput: /^\s*[}\])]/,
    },
});

const editorTheme = EditorView.theme({
    '&': {
        backgroundColor: 'var(--background)',
        color: 'var(--foreground)',
        fontSize: '12px',
    },
    '&.cm-focused': {
        outline: 'none',
    },
    '.cm-scroller': {
        fontFamily: 'var(--font-mono)',
        lineHeight: '1.5rem',
    },
    '.cm-content': {
        caretColor: 'var(--foreground)',
        minHeight: '100%',
        padding: '0.75rem 0',
    },
    '.cm-line': {
        padding: '0 0.75rem',
    },
    '.cm-gutters': {
        backgroundColor: 'color-mix(in oklab, var(--muted) 35%, transparent)',
        borderRight: '1px solid var(--border)',
        color: 'var(--muted-foreground)',
    },
    '.cm-lineNumbers .cm-gutterElement': {
        padding: '0 0.5rem 0 0.75rem',
    },
    '.cm-activeLine': {
        backgroundColor: 'color-mix(in oklab, var(--muted) 35%, transparent)',
    },
    '.cm-activeLineGutter': {
        backgroundColor: 'color-mix(in oklab, var(--muted) 55%, transparent)',
    },
    '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
        backgroundColor: 'color-mix(in oklab, var(--primary) 22%, transparent)',
    },
    '.cm-placeholder': {
        color: 'var(--muted-foreground)',
        opacity: '0.7',
    },
    '.cm-tooltip': {
        borderColor: 'var(--border)',
    },
    '.cm-tooltip-lint': {
        borderRadius: '0.5rem',
        backgroundColor: 'var(--background)',
        color: 'var(--foreground)',
        boxShadow: '0 10px 20px color-mix(in oklab, var(--foreground) 10%, transparent)',
        padding: '0.35rem 0.5rem',
    },
    '.cm-tooltip-lint ul': {
        margin: 0,
        padding: 0,
        listStyle: 'none',
    },
    '.cm-tooltip-lint li': {
        margin: 0,
    },
    '.cm-handlebarsToken': {
        borderRadius: '0.25rem',
        backgroundColor: 'color-mix(in oklab, var(--primary) 12%, transparent)',
        color: 'color-mix(in oklab, var(--primary) 68%, var(--foreground))',
    },
    '.cm-handlebarsBlock': {
        color: 'color-mix(in oklab, var(--primary) 76%, var(--foreground))',
        fontWeight: '600',
    },
    '.cm-handlebarsComment': {
        color: 'var(--muted-foreground)',
        fontStyle: 'italic',
    },
});

const handlebarsDecorator = new MatchDecorator({
    regexp: /{{{?[\s\S]*?}?}}/g,
    decoration: (match) => {
        const token = match[0];
        const className = token.startsWith('{{!')
            ? 'cm-handlebarsToken cm-handlebarsComment'
            : token.startsWith('{{#') || token.startsWith('{{/')
                ? 'cm-handlebarsToken cm-handlebarsBlock'
                : 'cm-handlebarsToken';

        return Decoration.mark({ class: className });
    },
});

const handlebarsHighlight = ViewPlugin.fromClass(class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
        this.decorations = handlebarsDecorator.createDeco(view);
    }

    update(update: ViewUpdate) {
        this.decorations = handlebarsDecorator.updateDeco(update, this.decorations);
    }
}, {
    decorations: (instance) => instance.decorations,
});

function languageExtensions(
    language: CodeLanguage,
    handlebarsContext?: CodeEditorProps['handlebarsContext'],
): Extension[] {
    switch (language) {
        case 'html': {
            const extensions: Extension[] = [
                html({ autoCloseTags: true, matchClosingTags: true }),
                handlebarsHighlight,
            ];

            if (handlebarsContext) {
                const source = createHandlebarsCompletionSource(handlebarsContext.variables, handlebarsContext.snippets);
                extensions.push(
                    htmlLanguage.data.of({ autocomplete: source }),
                    autocompletion({
                        activateOnTyping: true,
                        closeOnBlur: true,
                    }),
                );
            }

            return extensions;
        }
        case 'css':
            return [css()];
        case 'javascript':
            return [javascript({ jsx: true })];
        case 'graphql':
            return [graphqlLanguage];
    }
}

export const CodeEditor = forwardRef<CodeEditorHandle, CodeEditorProps>(function CodeEditor({
    id,
    value,
    onChange,
    language,
    rows = 12,
    placeholder,
    className,
    ariaLabel,
    showLanguageBadge = false,
    visible = true,
    diagnostics = [],
    handlebarsContext,
}, ref) {
    const viewRef = useRef<EditorView | null>(null);
    const editorHeight = `${Math.max(rows, 4) * 1.5 + 1.5}rem`;
    const extensions = useMemo<Extension[]>(
        () => [
            EditorState.tabSize.of(4),
            indentUnit.of('    '),
            editorTheme,
            lintGutter(),
            ...languageExtensions(language, handlebarsContext),
        ],
        [handlebarsContext, language],
    );

    useEffect(() => {
        const view = viewRef.current;
        if (!view) return;

        const lintDiagnostics: Diagnostic[] = diagnostics.map((diagnostic) => ({
            from: diagnostic.from,
            to: diagnostic.to,
            severity: diagnostic.severity,
            message: diagnostic.message,
            source: diagnostic.source,
        }));

        view.dispatch(setDiagnostics(view.state, lintDiagnostics));
    }, [diagnostics]);

    useEffect(() => {
        if (visible) {
            viewRef.current?.requestMeasure();
        }
    }, [visible]);

    useImperativeHandle(ref, () => ({
        focus: () => viewRef.current?.focus(),
        insertText: (text: string) => {
            const view = viewRef.current;
            if (!view) return;
            const { from, to } = view.state.selection.main;
            view.dispatch({
                changes: { from, to, insert: text },
                selection: { anchor: from + text.length },
                scrollIntoView: true,
            });
            view.focus();
        },
        wrapSelection: (before: string, after: string, fallbackText = '') => {
            const view = viewRef.current;
            if (!view) return;
            const { from, to, empty } = view.state.selection.main;
            const selected = empty ? fallbackText : view.state.sliceDoc(from, to);
            const insert = `${before}${selected}${after}`;
            const anchor = from + before.length;
            view.dispatch({
                changes: { from, to, insert },
                selection: {
                    anchor,
                    head: anchor + selected.length,
                },
                scrollIntoView: true,
            });
            view.focus();
        },
        toggleComment: () => {
            const view = viewRef.current;
            if (!view) return;
            toggleComment(view);
            view.focus();
        },
        duplicateLine: () => {
            const view = viewRef.current;
            if (!view) return;
            copyLineDown(view);
            view.focus();
        },
        navigateDiagnostic: (direction) => {
            const view = viewRef.current;
            if (!view) return;
            if (direction === 'previous') previousDiagnostic(view);
            else nextDiagnostic(view);
            view.focus();
        },
        closeCurrentBlock: () => {
            const view = viewRef.current;
            if (!view || language !== 'html') return;
            const insert = getCloseCurrentBlockSnippet(view.state.doc.toString(), view.state.selection.main.to);
            if (!insert) return;
            const { from, to } = view.state.selection.main;
            view.dispatch({
                changes: { from, to, insert },
                selection: { anchor: from + insert.length },
                scrollIntoView: true,
            });
            view.focus();
        },
    }), [language]);

    return (
        <div
            className={cn(
                'overflow-hidden rounded-lg border border-input bg-background',
                !visible && 'hidden',
                className,
            )}
        >
            {showLanguageBadge && (
                <div className="flex items-center border-b border-border bg-muted/40 px-3 py-1.5">
                    <span className="rounded-sm bg-background px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
                        {LANGUAGE_LABELS[language]}
                    </span>
                </div>
            )}
            <CodeMirror
                id={id}
                aria-label={ariaLabel}
                value={value}
                height={editorHeight}
                basicSetup={{
                    autocompletion: true,
                    bracketMatching: true,
                    closeBrackets: true,
                    foldGutter: true,
                    highlightActiveLine: true,
                    highlightActiveLineGutter: true,
                    lineNumbers: true,
                }}
                extensions={extensions}
                indentWithTab
                placeholder={placeholder}
                theme="light"
                onChange={onChange}
                onCreateEditor={(view: EditorView) => {
                    viewRef.current = view;
                }}
            />
        </div>
    );
});

function createHandlebarsCompletionSource(
    variables: TemplateVariable[],
    snippets: TemplateSnippetDefinition[],
) {
    return (context: CompletionContext) => {
        return getHandlebarsCompletionResult({
            doc: context.state.doc.toString(),
            pos: context.pos,
            explicit: context.explicit,
            variables,
            snippets,
        });
    };
}
