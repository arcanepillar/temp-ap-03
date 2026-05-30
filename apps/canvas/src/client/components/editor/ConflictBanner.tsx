/**
 * @module client/components/editor/ConflictBanner
 * Shown when the Canvas marker checksum in the BC page body doesn't match
 * the stored value — meaning the page was edited outside the editor.
 *
 * Offers two recovery paths:
 *   1. Restore — load the last saved Canvas project JSON from R2.
 *   2. Overwrite — discard the external edit, load the last Canvas project.
 *
 * "Import current HTML" is a V2 feature (HTML → block mapping has poor fidelity).
 */
import type { ReactNode } from 'react';
import { AlertTriangle, Code2, FileText, RotateCcw, ShieldAlert } from 'lucide-react';

interface ConflictBannerProps {
    projectId: string;
    revision: number;
    checksum?: string;
    lastPublishedAt?: string | null;
    managedSection?: string;
    onRestore: () => void;
    onOverwrite: () => void;
    isLoading: boolean;
}

interface ConflictSummary {
    elementCount: number;
    htmlBytes: number;
    hasScripts: boolean;
    hasForms: boolean;
}

export function ConflictBanner({
    onRestore,
    onOverwrite,
    isLoading,
    revision,
    checksum,
    lastPublishedAt,
    managedSection,
}: ConflictBannerProps) {
    const summary = summarizeManagedSection(managedSection);
    const publishedLabel = formatDate(lastPublishedAt);

    return (
        <div className="border-b border-amber-500/30 bg-amber-950/40 px-4 py-3">
            <div className="flex items-start gap-4">
                <div className="mt-0.5 flex-shrink-0 rounded-md bg-amber-500/15 p-2 text-amber-300">
                    <ShieldAlert size={18} />
                </div>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-amber-300">
                        This page was edited outside Canvas
                    </p>
                    <p className="mt-0.5 text-xs leading-5 text-amber-400/80">
                        The managed Canvas section no longer matches revision {revision}. Restore the
                        last Canvas version to keep editing safely, or overwrite to publish over the
                        external BigCommerce changes on your next save.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                        <SummaryBadge icon={<RotateCcw size={11} />} label={`Canvas rev ${revision}`} />
                        {publishedLabel && <SummaryBadge icon={<FileText size={11} />} label={`Published ${publishedLabel}`} />}
                        {checksum && <SummaryBadge icon={<Code2 size={11} />} label={`Checksum ${checksum.slice(0, 12)}...`} />}
                        <SummaryBadge icon={<Code2 size={11} />} label={`${summary.elementCount} elements`} />
                        <SummaryBadge icon={<FileText size={11} />} label={`${formatBytes(summary.htmlBytes)} HTML`} />
                        {summary.hasScripts && <SummaryBadge tone="warning" icon={<AlertTriangle size={11} />} label="Script tag present" />}
                        {summary.hasForms && <SummaryBadge tone="warning" icon={<AlertTriangle size={11} />} label="Form markup present" />}
                    </div>
                </div>
                <div className="flex flex-shrink-0 items-center gap-2">
                    <button
                        onClick={onRestore}
                        disabled={isLoading}
                        className="rounded-md bg-amber-500 px-3 py-1.5 text-xs font-medium text-amber-950 transition hover:bg-amber-400 disabled:opacity-50"
                    >
                        {isLoading ? 'Loading...' : 'Restore last version'}
                    </button>
                    <button
                        onClick={onOverwrite}
                        disabled={isLoading}
                        className="rounded-md border border-amber-500/40 px-3 py-1.5 text-xs text-amber-300 transition hover:bg-amber-950/60 disabled:opacity-50"
                    >
                        Overwrite external changes
                    </button>
                </div>
            </div>
        </div>
    );
}

/** Builds a small non-destructive summary of the externally edited section. */
function summarizeManagedSection(managedSection: string | undefined): ConflictSummary {
    const html = managedSection ?? '';
    return {
        elementCount: html.match(/<\s*[a-z][^>]*>/gi)?.length ?? 0,
        htmlBytes: new Blob([html]).size,
        hasScripts: /<\s*script\b/i.test(html),
        hasForms: /<\s*form\b/i.test(html),
    };
}

/** Formats byte counts for compact conflict metadata badges. */
function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes}B`;
    if (bytes < 1_048_576) return `${(bytes / 1024).toFixed(1)}KB`;
    return `${(bytes / 1_048_576).toFixed(1)}MB`;
}

function formatDate(value: string | null | undefined): string {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function SummaryBadge({
    icon,
    label,
    tone = 'default',
}: {
    icon: ReactNode;
    label: string;
    tone?: 'default' | 'warning';
}) {
    return (
        <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] ${
            tone === 'warning'
                ? 'border-red-400/30 bg-red-500/10 text-red-200'
                : 'border-amber-500/25 bg-amber-500/10 text-amber-200'
        }`}
        >
            {icon}
            {label}
        </span>
    );
}
