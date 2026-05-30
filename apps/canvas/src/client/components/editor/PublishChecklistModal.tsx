/**
 * @module client/components/editor/PublishChecklistModal
 * Pre-publish quality checklist modal.
 * Uses --editor-* CSS variables for consistent light/dark theming.
 */
import { useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Lightbulb, Monitor, Smartphone, XCircle, X } from 'lucide-react';
import type { QualityIssue, QualityReport } from './page-quality';

interface PublishPreview {
    html: string;
    css: string;
}

interface PublishChecklistModalProps {
    report: QualityReport;
    preview: PublishPreview | null;
    isSaving: boolean;
    isSavingDraft?: boolean;
    onClose: () => void;
    onContinue: () => void;
    onSaveDraft: () => void;
    onSelectIssue: (issue: QualityIssue) => void;
}

export function PublishChecklistModal({
    report, preview, isSaving, isSavingDraft,
    onClose, onContinue, onSaveDraft, onSelectIssue,
}: PublishChecklistModalProps) {
    const hasErrors = report.errors.length > 0;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ background: 'rgb(0 0 0 / 0.6)' }}>
            <div
                className="flex max-h-[86vh] w-full max-w-5xl flex-col rounded-xl shadow-2xl"
                style={{ background: 'var(--editor-surface)', border: '1px solid var(--editor-border)' }}
            >
                {/* Header */}
                <div
                    className="flex items-start gap-3 px-4 py-4"
                    style={{ borderBottom: '1px solid var(--editor-border)' }}
                >
                    <div
                        className="rounded-lg p-2"
                        style={hasErrors
                            ? { background: 'rgb(239 68 68 / 0.12)', color: '#ef4444' }
                            : { background: 'rgb(245 158 11 / 0.12)', color: '#d97706' }
                        }
                    >
                        {hasErrors ? <XCircle size={18} /> : <AlertTriangle size={18} />}
                    </div>
                    <div className="min-w-0 flex-1">
                        <h2 className="text-sm font-semibold" style={{ color: 'var(--editor-text)' }}>Publish checklist</h2>
                        <p className="mt-1 text-xs leading-5" style={{ color: 'var(--editor-text-muted)' }}>
                            {hasErrors
                                ? 'Fix blocking issues before publishing this page.'
                                : 'Review warnings before publishing this page.'}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded p-1 transition"
                        style={{ color: 'var(--editor-text-faint)' }}
                        title="Close"
                    >
                        <X size={16} />
                    </button>
                </div>

                {/* Body — two columns */}
                <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] overflow-hidden">
                    <div
                        className="min-h-0 overflow-y-auto px-4 py-3"
                        style={{ borderRight: '1px solid var(--editor-border)' }}
                    >
                        <ScoreSummary report={report} />
                        <IssueGroup title="Errors" emptyText="No blocking issues" issues={report.errors} onSelectIssue={onSelectIssue} />
                        <IssueGroup title="Warnings" emptyText="No warnings" issues={report.warnings} onSelectIssue={onSelectIssue} />
                    </div>
                    <PublishPreviewPanel preview={preview} />
                </div>

                {/* Footer */}
                <div
                    className="flex justify-end gap-2 px-4 py-3"
                    style={{ borderTop: '1px solid var(--editor-border)' }}
                >
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isSaving || isSavingDraft}
                        className="rounded-md px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50"
                        style={{ border: '1px solid var(--editor-border)', color: 'var(--editor-text-muted)' }}
                    >
                        Back to editor
                    </button>
                    <button
                        type="button"
                        onClick={onSaveDraft}
                        disabled={isSaving || isSavingDraft}
                        className="rounded-md px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50"
                        style={{ border: '1px solid rgb(16 185 129 / 0.4)', color: '#059669' }}
                    >
                        {isSavingDraft ? 'Saving draft...' : 'Save draft'}
                    </button>
                    {!hasErrors && (
                        <button
                            type="button"
                            onClick={onContinue}
                            disabled={isSaving || isSavingDraft}
                            className="rounded-md px-3 py-1.5 text-xs font-medium text-white transition disabled:cursor-not-allowed disabled:opacity-50"
                            style={{ background: 'var(--editor-accent)' }}
                        >
                            {isSaving ? 'Publishing...' : 'Publish anyway'}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}

function PublishPreviewPanel({ preview }: { preview: PublishPreview | null }) {
    const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
    const srcDoc = preview ? buildPreviewSrcDoc(preview) : '';
    const width = device === 'mobile' ? 390 : 1024;

    return (
        <section className="flex min-h-0 flex-col" style={{ background: 'var(--editor-bg)' }}>
            <div
                className="flex items-center justify-between px-3 py-2"
                style={{ borderBottom: '1px solid var(--editor-border)' }}
            >
                <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--editor-text-faint)' }}>
                        Publish preview
                    </p>
                    <p className="mt-0.5 text-[10px]" style={{ color: 'var(--editor-text-faint)' }}>
                        Compiled HTML/CSS before server sanitization
                    </p>
                </div>
                <div
                    className="flex overflow-hidden rounded-md"
                    style={{ border: '1px solid var(--editor-border)' }}
                >
                    <DeviceBtn active={device === 'desktop'} icon={<Monitor size={12} />} label="Desktop" onClick={() => setDevice('desktop')} />
                    <DeviceBtn active={device === 'mobile'} icon={<Smartphone size={12} />} label="Mobile" onClick={() => setDevice('mobile')} />
                </div>
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-3" style={{ background: 'var(--editor-surface-raised)' }}>
                {preview ? (
                    <div
                        className="mx-auto h-full overflow-hidden rounded-md shadow-xl transition-[width]"
                        style={{ width: `${width}px`, maxWidth: '100%', border: '1px solid var(--editor-border)', background: '#fff' }}
                    >
                        <iframe
                            title={`${device} publish preview`}
                            srcDoc={srcDoc}
                            sandbox=""
                            className="h-full min-h-105 w-full bg-white"
                        />
                    </div>
                ) : (
                    <div
                        className="flex h-full items-center justify-center rounded-md text-xs"
                        style={{ border: '1px solid var(--editor-border)', color: 'var(--editor-text-faint)' }}
                    >
                        Preview unavailable.
                    </div>
                )}
            </div>
        </section>
    );
}

function DeviceBtn({ active, icon, label, onClick }: { active: boolean; icon: ReactNode; label: string; onClick: () => void }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="flex items-center gap-1 px-2 py-1 text-[10px] transition"
            style={active
                ? { background: 'var(--editor-accent)', color: '#fff' }
                : { background: 'var(--editor-surface-raised)', color: 'var(--editor-text-muted)' }
            }
        >
            {icon}
            {label}
        </button>
    );
}

function buildPreviewSrcDoc(preview: PublishPreview): string {
    return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
html, body { margin: 0; min-height: 100%; background: #fff; color: #111827; }
*, *::before, *::after { box-sizing: border-box; }
${preview.css}
</style>
</head>
<body>
${preview.html}
</body>
</html>`;
}

function ScoreSummary({ report }: { report: QualityReport }) {
    const gradeLabel: Record<QualityReport['grade'], string> = {
        excellent: 'Excellent', good: 'Good', 'needs-work': 'Needs work', blocked: 'Blocked',
    };

    const scoreColor = report.grade === 'blocked' ? '#ef4444'
        : report.score >= 90 ? '#059669'
        : report.score >= 75 ? 'var(--editor-accent)'
        : '#d97706';

    return (
        <section
            className="mb-4 rounded-lg p-3"
            style={{ background: 'var(--editor-surface-raised)', border: '1px solid var(--editor-border)' }}
        >
            <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--editor-text-faint)' }}>
                        Quality score
                    </p>
                    <p className="mt-1 text-xs" style={{ color: 'var(--editor-text-muted)' }}>
                        {gradeLabel[report.grade]} · {report.summary.componentCount} elements · {report.summary.imageCount} images
                    </p>
                </div>
                <div className="text-2xl font-semibold" style={{ color: scoreColor }}>{report.score}</div>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
                {report.metrics.map((metric) => (
                    <div key={metric.id} title={metric.detail}>
                        <div className="h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--editor-border)' }}>
                            <div
                                className="h-full rounded-full"
                                style={{
                                    width: `${metric.score}%`,
                                    background: metric.score >= 90 ? '#059669' : metric.score >= 75 ? 'var(--editor-accent)' : metric.score >= 50 ? '#d97706' : '#ef4444',
                                }}
                            />
                        </div>
                        <p className="mt-1 truncate text-[9px]" style={{ color: 'var(--editor-text-faint)' }}>{metric.label}</p>
                    </div>
                ))}
            </div>
            <QuickWinHint report={report} />
        </section>
    );
}

/**
 * Shows the single highest-value improvement a merchant can make.
 * Only rendered when warnings exist — errors have their own blocking UX.
 */
function QuickWinHint({ report }: { report: QualityReport }) {
    const altTextCount = report.warnings.filter(
        (w) => w.category === 'accessibility' && w.title.toLowerCase().includes('alt text'),
    ).length;
    const placeholderCount = report.warnings.filter((w) => w.category === 'content').length;
    const linkCount = report.warnings.filter((w) => w.category === 'links').length;

    let hint: string | null = null;
    if (altTextCount > 0) {
        hint = `Add alt text to ${altTextCount} image${altTextCount === 1 ? '' : 's'} to improve accessibility score.`;
    } else if (placeholderCount > 0) {
        hint = `Replace placeholder copy in ${placeholderCount} element${placeholderCount === 1 ? '' : 's'} before publishing.`;
    } else if (linkCount > 0) {
        hint = `Fix ${linkCount} link${linkCount === 1 ? '' : 's'} with missing or weak destinations.`;
    }

    if (!hint) return null;

    return (
        <div
            className="mt-3 flex items-start gap-2 rounded-md px-3 py-2 text-xs"
            style={{ background: 'rgb(245 158 11 / 0.08)', border: '1px solid rgb(245 158 11 / 0.2)', color: '#d97706' }}
        >
            <Lightbulb size={12} className="mt-0.5 shrink-0" />
            <span>{hint}</span>
        </div>
    );
}

function IssueGroup({ title, emptyText, issues, onSelectIssue }: {
    title: string; emptyText: string; issues: QualityIssue[]; onSelectIssue: (issue: QualityIssue) => void;
}) {
    return (
        <section className="mb-4 last:mb-0">
            <div className="mb-2 flex items-center justify-between">
                <h3 className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--editor-text-faint)' }}>
                    {title}
                </h3>
                <span className="text-[10px]" style={{ color: 'var(--editor-text-faint)' }}>{issues.length}</span>
            </div>

            {issues.length === 0 ? (
                <div
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs"
                    style={{ border: '1px solid var(--editor-border)', background: 'var(--editor-surface-raised)', color: 'var(--editor-text-muted)' }}
                >
                    <CheckCircle2 size={13} style={{ color: '#059669' }} />
                    {emptyText}
                </div>
            ) : (
                <div className="space-y-1.5">
                    {issues.map((issue) => (
                        <button
                            key={issue.id}
                            type="button"
                            onClick={() => onSelectIssue(issue)}
                            className="w-full rounded-lg px-3 py-2 text-left transition"
                            style={{ border: '1px solid var(--editor-border)', background: 'var(--editor-surface-raised)' }}
                            onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--editor-accent)'; }}
                            onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--editor-border)'; }}
                        >
                            <span
                                className="text-xs font-medium"
                                style={{ color: issue.severity === 'error' ? '#ef4444' : '#d97706' }}
                            >
                                {issue.title}
                            </span>
                            <span className="mt-0.5 block text-[10px] leading-4" style={{ color: 'var(--editor-text-muted)' }}>
                                {issue.detail}
                            </span>
                        </button>
                    ))}
                </div>
            )}
        </section>
    );
}
