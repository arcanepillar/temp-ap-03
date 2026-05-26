'use client';

import { useMemo, useState, type ReactNode } from 'react';
import {
    Check,
    Circle,
    Code2,
    Database,
    Eye,
    FileText,
    PanelLeft,
    Rocket,
    Settings2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type TemplateBuilderStepId = 'setup' | 'settings' | 'template' | 'data' | 'preview' | 'publish';

export interface TemplateBuilderStep {
    id: TemplateBuilderStepId;
    label: string;
    description: string;
    content: ReactNode;
    badge?: ReactNode;
    isComplete?: boolean;
}

interface Props {
    title: string;
    subtitle?: string;
    steps: TemplateBuilderStep[];
    isDirty: boolean;
    errorCount: number;
    warningCount: number;
    saving: boolean;
    canSave: boolean;
    saveLabel: string;
    onCancel: () => void;
    onSave: () => void;
}

const STEP_ICONS: Record<TemplateBuilderStepId, typeof FileText> = {
    setup: FileText,
    settings: Settings2,
    template: Code2,
    data: Database,
    preview: Eye,
    publish: Rocket,
};

/**
 * Reusable multi-step template builder layout. Renders a step navigation sidebar and a
 * content area that displays the active step's content. The sidebar collapses to a
 * horizontal scroll row on small screens and becomes a vertical nav on `lg` breakpoints.
 *
 * `isDirty`/`canSave`/`saving` are controlled entirely by the parent — this component
 * owns only the active step selection. Error and warning counts are shown as badges in
 * the header so merchants can see validation state without leaving the current step.
 */
export function TemplateBuilderShell({
    title,
    subtitle,
    steps,
    isDirty,
    errorCount,
    warningCount,
    saving,
    canSave,
    saveLabel,
    onCancel,
    onSave,
}: Props) {
    const [activeStepId, setActiveStepId] = useState<TemplateBuilderStepId>(steps[0]?.id ?? 'setup');
    const activeStep = useMemo(
        () => steps.find((step) => step.id === activeStepId) ?? steps[0],
        [activeStepId, steps],
    );

    return (
        <div className="min-h-[calc(100vh-9rem)] overflow-hidden rounded-lg border border-border bg-background">
            <div className="border-b border-border bg-muted/20 px-4 py-3 sm:px-5">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <h2 className="truncate text-base font-semibold">{title}</h2>
                            {isDirty && <Badge variant="secondary" className="text-[10px]">Draft</Badge>}
                            {!isDirty && <Badge variant="outline" className="text-[10px]">Saved</Badge>}
                        </div>
                        {subtitle && <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <IssueBadge label="Errors" count={errorCount} tone="error" />
                        <IssueBadge label="Warnings" count={warningCount} tone="warning" />
                        <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
                            Cancel
                        </Button>
                        <Button type="button" onClick={onSave} disabled={saving || !canSave}>
                            {saving ? 'Saving...' : saveLabel}
                        </Button>
                    </div>
                </div>
            </div>

            <div className="grid min-h-[calc(100vh-14rem)] lg:grid-cols-[240px_minmax(0,1fr)]">
                <aside className="border-b border-border bg-muted/10 p-3 lg:border-b-0 lg:border-r">
                    <div className="mb-2 hidden items-center gap-2 px-2 text-xs font-medium text-muted-foreground lg:flex">
                        <PanelLeft className="size-3.5" />
                        Builder
                    </div>
                    <nav className="flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible">
                        {steps.map((step, index) => (
                            <StepButton
                                key={step.id}
                                step={step}
                                index={index}
                                active={step.id === activeStep.id}
                                onClick={() => setActiveStepId(step.id)}
                            />
                        ))}
                    </nav>
                </aside>

                <main className="min-w-0">
                    <div className="border-b border-border px-4 py-3 sm:px-6">
                        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                                <h3 className="text-sm font-semibold">{activeStep.label}</h3>
                                <p className="text-sm text-muted-foreground">{activeStep.description}</p>
                            </div>
                            {activeStep.badge}
                        </div>
                    </div>
                    <div className="min-w-0 p-4 sm:p-6">
                        {activeStep.content}
                    </div>
                </main>
            </div>
        </div>
    );
}

/**
 * Individual step button in the builder sidebar. Shows the step icon, sequential number,
 * label, and a completion checkmark when `isComplete` is true. Active state is styled with
 * a background lift so the current step is visually distinct from others.
 */
function StepButton({
    step,
    index,
    active,
    onClick,
}: {
    step: TemplateBuilderStep;
    index: number;
    active: boolean;
    onClick: () => void;
}) {
    const Icon = STEP_ICONS[step.id];
    const StateIcon = step.isComplete ? Check : Circle;

    return (
        <button
            type="button"
            onClick={onClick}
            className={cn(
                'flex min-w-[190px] items-start gap-2 rounded-md border px-3 py-2 text-left transition-colors lg:min-w-0',
                active
                    ? 'border-foreground/20 bg-background shadow-sm'
                    : 'border-transparent text-muted-foreground hover:border-border hover:bg-background/70 hover:text-foreground',
            )}
        >
            <span className={cn(
                'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md border',
                active ? 'border-foreground/20 bg-muted text-foreground' : 'border-border bg-background text-muted-foreground',
            )}>
                <Icon className="size-3.5" />
            </span>
            <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                    <span className="text-[11px] text-muted-foreground">{index + 1}</span>
                    <span className="truncate text-sm font-medium">{step.label}</span>
                    <StateIcon className={cn('ml-auto size-3', step.isComplete && 'text-primary')} />
                </span>
                <span className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{step.description}</span>
            </span>
        </button>
    );
}

/** Renders a count badge for template validation issues. Hidden when count is 0 (shows outline style instead of colored). */
function IssueBadge({ label, count, tone }: { label: string; count: number; tone: 'error' | 'warning' }) {
    if (count === 0) {
        return <Badge variant="outline" className="text-[10px]">{label}: 0</Badge>;
    }

    return (
        <Badge variant={tone === 'error' ? 'destructive' : 'secondary'} className="text-[10px]">
            {label}: {count}
        </Badge>
    );
}
