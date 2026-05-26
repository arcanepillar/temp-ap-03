'use client';

/**
 * TemplateVariables — variables reference panel for the template authoring UI.
 *
 * Displays all schema variables grouped by scope (root, hidden, array loops, array fields).
 * Each variable has two actions:
 * - Copy / Insert: clicks `onInsert` with the variable's Handlebars `template` snippet.
 * - Locate: clicks `onLocate` with the schema reference so the schema builder can
 *   scroll and highlight the corresponding field.
 *
 * Used as a quick-reference panel alongside the code editor so authors don't need
 * to look at the schema builder to know the variable names available in the template.
 */
import { cn } from '@arcane/ui';
import { toast } from 'sonner';
import { Copy, Search } from 'lucide-react';
import type { TemplateSchemaReference, TemplateVariable } from '../template-authoring';

interface Props {
    variables: TemplateVariable[];
    className?: string;
    onInsert?: (snippet: string) => void;
    onLocate?: (variable: TemplateSchemaReference) => void;
}

export function TemplateVariables({ variables, className, onInsert, onLocate }: Props) {
    if (variables.length === 0) return null;
    const groups = [
        { label: 'Root', variables: variables.filter(variable => variable.scope === 'root') },
        { label: 'Hidden', variables: variables.filter(variable => variable.scope === 'hidden') },
        { label: 'Array loops', variables: variables.filter(variable => variable.scope === 'array') },
        { label: 'Array fields', variables: variables.filter(variable => variable.scope === 'arrayField') },
    ].filter(group => group.variables.length > 0);

    const handlePrimaryAction = (variable: TemplateVariable) => {
        if (onInsert) {
            onInsert(variable.template);
            toast.success('Template variable inserted.');
            return;
        }
        void copyVariable(variable);
    };

    const copyVariable = async (variable: TemplateVariable) => {
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(variable.template);
            } else {
                copyWithTextarea(variable.template);
            }
            toast.success('Template variable copied.');
        } catch {
            toast.error('Could not copy template variable.');
        }
    };

    return (
        <div className={cn('rounded-md bg-muted/40 border border-border px-3 py-2', className)}>
            <p className="mb-1.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wide">
                Template variables
            </p>
            <div className="grid gap-2">
                {groups.map(group => (
                    <div key={group.label} className="grid gap-1">
                        <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{group.label}</p>
                        <div className="flex flex-wrap gap-1.5">
                            {group.variables.map((variable, index) => (
                                <span
                                    key={variable._id || `${variable.id}-${variable.type}-${index}`}
                                    className="inline-flex max-w-full items-stretch overflow-hidden rounded border border-border bg-background transition-colors hover:border-primary/60"
                                >
                                    <button
                                        type="button"
                                        title={onInsert ? `Insert ${variable.label} (${variable.type})` : `Copy ${variable.label} (${variable.type})`}
                                        aria-label={onInsert ? `Insert ${variable.display}` : `Copy ${variable.display}`}
                                        onClick={() => handlePrimaryAction(variable)}
                                        className="min-w-0 px-1.5 py-0.5 text-left text-[11px] font-mono cursor-copy select-all hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                        <code className="whitespace-normal break-all font-mono">{variable.display}</code>
                                    </button>
                                    {onInsert && (
                                        <button
                                            type="button"
                                            title={`Copy ${variable.label} (${variable.type})`}
                                            aria-label={`Copy ${variable.display}`}
                                            onClick={() => void copyVariable(variable)}
                                            className="border-l border-border px-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        >
                                            <Copy className="size-3" />
                                        </button>
                                    )}
                                    {onLocate && (
                                        <button
                                            type="button"
                                            title={`Find ${variable.label} in schema`}
                                            aria-label={`Find ${variable.display} in schema`}
                                            onClick={() => onLocate(variable)}
                                            className="border-l border-border px-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        >
                                            <Search className="size-3" />
                                        </button>
                                    )}
                                </span>
                            ))}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

function copyWithTextarea(value: string) {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
}
