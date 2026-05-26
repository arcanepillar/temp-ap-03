'use client';

/**
 * Template authoring UI components and helpers for the schema-aware editor.
 *
 * Exports:
 * - `TemplateSnippetBar` — horizontal toolbar for inserting common Handlebars patterns.
 * - `TemplateValidationPanel` — lists validation errors and warnings with click-to-focus on schema fields.
 * - `TemplatePreview` — sandboxed `<iframe>` rendering the preview HTML document.
 * - `TemplateChangeSummaryPanel` — shows which fields changed before a save with version bump info.
 * - `getTemplateSnippetDefinitions` — generates snippet list from the current variable context.
 * - `getFirstRootVariable` / `getFirstArrayVariable` — helpers for snippet placeholder substitution.
 */
import { Braces, Eye, ImageIcon, ListTree, Package, ShieldAlert, Sparkles } from 'lucide-react';
import { Badge } from '@arcane/ui';
import { Button } from '@arcane/ui';
import { formatTemplateVersion, nextTemplateVersion } from '../template-version';
import { cn } from '@arcane/ui';
import type {
    TemplateIssueEditor,
    TemplateSchemaReference,
    TemplateValidationIssue,
    TemplateValidationReport,
    TemplateVariable,
    getTemplateChangeSummary,
} from '../template-authoring';

type ChangeSummary = ReturnType<typeof getTemplateChangeSummary>;
export interface TemplateSnippetDefinition {
    icon: typeof Braces;
    label: string;
    value: string;
    detail: string;
}

interface SnippetBarProps {
    variables: TemplateVariable[];
    onInsert: (snippet: string) => void;
}

interface ValidationPanelProps {
    report: TemplateValidationReport;
    onRequestSchemaFocus?: (reference: TemplateSchemaReference) => void;
}

interface PreviewProps {
    srcDoc: string;
    className?: string;
    iframeClassName?: string;
}

interface ChangeSummaryPanelProps {
    changes: ChangeSummary;
    currentVersion?: number | null;
    lastSavedAt?: string | Date | null;
}

export const getFirstRootVariable = (variables: TemplateVariable[]) =>
    variables.find(variable => variable.scope === 'root' || variable.scope === 'hidden')?.id ?? 'variable';

export const getFirstArrayVariable = (variables: TemplateVariable[]) =>
    variables.find(variable => variable.scope === 'array')?.id ?? 'items';

export function getTemplateSnippetDefinitions(variables: TemplateVariable[]): TemplateSnippetDefinition[] {
    const rootVariable = getFirstRootVariable(variables);
    const arrayVariable = getFirstArrayVariable(variables);

    return [
        {
            icon: Braces,
            label: 'If',
            value: `{{#if ${rootVariable}}}\n  \n{{/if}}`,
            detail: `Conditionally render content when "${rootVariable}" is truthy.`,
        },
        {
            icon: Braces,
            label: 'Unless',
            value: `{{#unless ${rootVariable}}}\n  \n{{/unless}}`,
            detail: `Conditionally render content when "${rootVariable}" is empty or false.`,
        },
        {
            icon: Braces,
            label: 'Else',
            value: '{{else}}',
            detail: 'Alternate branch for an existing if or unless block.',
        },
        {
            icon: ListTree,
            label: 'Each',
            value: `{{#each ${arrayVariable}}}\n  \n{{/each}}`,
            detail: `Loop through "${arrayVariable}" and render each entry.`,
        },
        {
            icon: ImageIcon,
            label: 'Image',
            value: `<img src="{{image.src}}" alt="{{image.alt}}">`,
            detail: 'Basic image markup with bound src and alt attributes.',
        },
        {
            icon: Package,
            label: 'Product',
            value: `<a href="{{product.url}}">{{product.name}}</a>`,
            detail: 'Basic anchor example for bound product data.',
        },
    ];
}

export function TemplateSnippetBar({ variables, onInsert }: SnippetBarProps) {
    const snippets = getTemplateSnippetDefinitions(variables);

    return (
        <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Snippets</span>
            {snippets.map((snippet) => {
                const Icon = snippet.icon;
                return (
                    <Button
                        key={snippet.label}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 gap-1.5 px-2 text-xs"
                        onClick={() => onInsert(snippet.value)}
                    >
                        <Icon className="size-3.5" />
                        {snippet.label}
                    </Button>
                );
            })}
        </div>
    );
}

const EDITOR_LABELS: Record<TemplateIssueEditor, string> = {
    html: 'HTML',
    css: 'CSS',
    js: 'JS',
    query: 'Query',
};

export function TemplateValidationPanel({ report, onRequestSchemaFocus }: ValidationPanelProps) {
    const hasErrors = report.errors.length > 0;
    const hasWarnings = report.warnings.length > 0;
    if (!hasErrors && !hasWarnings) {
        return (
            <div className="rounded-md border border-border bg-muted/30 px-3 py-2">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Sparkles className="size-3.5" />
                    Schema and template references look consistent.
                </div>
            </div>
        );
    }

    return (
        <div className="rounded-md border border-border bg-muted/30 px-3 py-2">
            <div className="mb-2 flex items-center gap-2">
                <ShieldAlert className={hasErrors ? 'size-3.5 text-destructive' : 'size-3.5 text-muted-foreground'} />
                <span className="text-xs font-medium">Template checks</span>
                {hasErrors && <Badge variant="destructive" className="text-[10px]">{report.errors.length} error{report.errors.length === 1 ? '' : 's'}</Badge>}
                {hasWarnings && <Badge variant="secondary" className="text-[10px]">{report.warnings.length} warning{report.warnings.length === 1 ? '' : 's'}</Badge>}
            </div>
            <div className="grid gap-1.5 text-xs">
                {report.errors.map((issue, index) => (
                    <TemplateValidationIssueRow
                        key={`error:${issue.code}:${issue.message}:${index}`}
                        issue={issue}
                        tone="error"
                        onRequestSchemaFocus={onRequestSchemaFocus}
                    />
                ))}
                {report.warnings.map((issue, index) => (
                    <TemplateValidationIssueRow
                        key={`warning:${issue.code}:${issue.message}:${index}`}
                        issue={issue}
                        tone="warning"
                        onRequestSchemaFocus={onRequestSchemaFocus}
                    />
                ))}
            </div>
        </div>
    );
}

function TemplateValidationIssueRow({
    issue,
    tone,
    onRequestSchemaFocus,
}: {
    issue: TemplateValidationIssue;
    tone: 'error' | 'warning';
    onRequestSchemaFocus?: (reference: TemplateSchemaReference) => void;
}) {
    const textClassName = tone === 'error' ? 'text-destructive' : 'text-muted-foreground';

    return (
        <div className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-border/60 bg-background/70 px-2.5 py-2">
            <div className="min-w-0 flex-1">
                <p className={textClassName}>{issue.message}</p>
                {(issue.editor || issue.schemaReference) && (
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                        {issue.editor && (
                            <Badge variant="outline" className="text-[10px]">
                                {EDITOR_LABELS[issue.editor]}
                            </Badge>
                        )}
                        {issue.schemaReference && (
                            <Badge variant="outline" className="text-[10px]">
                                {formatSchemaReference(issue.schemaReference)}
                            </Badge>
                        )}
                    </div>
                )}
            </div>
            {issue.schemaReference && onRequestSchemaFocus && (
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-[11px]"
                    onClick={() => onRequestSchemaFocus(issue.schemaReference!)}
                >
                    Find in schema
                </Button>
            )}
        </div>
    );
}

function formatSchemaReference(reference: TemplateSchemaReference) {
    if (reference.scope === 'array') return `Array: ${reference.label}`;
    if (reference.scope === 'arrayField') return `Array field: ${reference.arrayLabel ?? reference.arrayId ?? 'array'}.${reference.label}`;
    if (reference.scope === 'hidden') return `Hidden setting: ${reference.label}`;
    return `Field: ${reference.label}`;
}

export function TemplatePreview({ srcDoc, className, iframeClassName }: PreviewProps) {
    return (
        <div className={cn('overflow-hidden rounded-md border border-border', className)}>
            <div className="flex items-center gap-2 border-b border-border bg-muted/40 px-3 py-2">
                <Eye className="size-3.5 text-muted-foreground" />
                <span className="text-xs font-medium">Sandbox preview</span>
            </div>
            <iframe
                title="Template preview"
                sandbox="allow-scripts"
                referrerPolicy="no-referrer"
                srcDoc={srcDoc}
                className={cn('h-72 w-full bg-background', iframeClassName)}
            />
        </div>
    );
}

export function TemplateChangeSummaryPanel({ changes, currentVersion, lastSavedAt }: ChangeSummaryPanelProps) {
    const willBumpVersion = changes.length > 0 && currentVersion !== undefined && currentVersion !== null;

    return (
        <div className="rounded-md border border-border bg-muted/30 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium">Save state</span>
                {lastSavedAt && (
                    <span className="text-xs text-muted-foreground">
                        Last saved {new Date(lastSavedAt).toLocaleString()}
                    </span>
                )}
                {willBumpVersion && (
                    <Badge variant="secondary" className="text-[10px]">
                        v{formatTemplateVersion(currentVersion)} to v{formatTemplateVersion(nextTemplateVersion(currentVersion))}
                    </Badge>
                )}
            </div>
            {changes.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                    {changes.map((change) => (
                        <Badge key={String(change.key)} variant="outline" className="text-[10px]">
                            {change.label}: {change.beforeLines} to {change.afterLines} lines
                        </Badge>
                    ))}
                </div>
            ) : (
                <p className="mt-1 text-xs text-muted-foreground">No BigCommerce-facing changes yet.</p>
            )}
        </div>
    );
}
