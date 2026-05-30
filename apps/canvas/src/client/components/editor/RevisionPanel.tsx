/**
 * @module client/components/editor/RevisionPanel
 * Revision history panel shown in the history drawer of the Canvas editor.
 *
 * Lists published snapshots for the current page and lets merchants:
 *   - Restore the full page from a past snapshot
 *   - Insert a single section from a past snapshot into the current page
 *   - Rename a revision label inline (double-click the label)
 *
 * Only shown when the store's plan includes revision history (Starter+).
 * Free-tier stores see an upgrade prompt instead.
 *
 * Styling uses --editor-* CSS variables from globals.css for consistent theming.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Check, History, Loader2, Lock, Plus, RefreshCw, RotateCcw, X } from 'lucide-react';

interface Revision {
    revision: number;
    publishedAt: string;
    note?: string | null;
}

interface RevisionPanelProps {
    pageId: number;
    channelId: number;
    /** Whether the current plan tier includes revision history. */
    hasRevisionHistory: boolean;
    /** Changes after a successful publish so the list can refresh in-place. */
    refreshKey?: string | number | null;
    /** Called with the presigned R2 URL when the merchant restores a revision. */
    onRestore: (projectJsonUrl: string, revision: number) => void;
    /** Inserts one top-level component from a past revision into the current page. */
    onInsertSection: (componentJson: unknown, revision: number, projectData: unknown) => void;
}

interface ProjectComponentNode {
    type?: string;
    tagName?: string;
    name?: string;
    content?: string;
    attributes?: Record<string, unknown>;
    components?: ProjectComponentNode[] | string;
}

interface RevisionSection {
    id: string;
    label: string;
    component: ProjectComponentNode;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(path, init);
    if (!res.ok) {
        const body = await res.json().catch(() => ({ message: res.statusText })) as { message?: string };
        throw new Error(body.message ?? `HTTP ${res.status}`);
    }
    return res.json() as Promise<T>;
}

function formatDate(iso: string): string {
    const d = new Date(iso);
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) +
        ' · ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/** Finds GrapesJS top-level components in the stored project JSON snapshot. */
function extractRevisionSections(projectData: unknown): RevisionSection[] {
    const data = projectData as {
        pages?: Array<{ frames?: Array<{ component?: ProjectComponentNode }> }>;
        components?: ProjectComponentNode[] | ProjectComponentNode;
    };
    const wrapperComponents = data.pages?.[0]?.frames?.[0]?.component?.components;
    const components = Array.isArray(wrapperComponents)
        ? wrapperComponents
        : Array.isArray(data.components)
          ? data.components
          : data.components && typeof data.components === 'object'
            ? [data.components]
            : [];

    return components.map((component, index) => ({
        id: `section-${index}`,
        label: componentLabel(component, index),
        component,
    }));
}

function componentLabel(component: ProjectComponentNode, index: number): string {
    const attrs = component.attributes ?? {};
    const className = typeof attrs.class === 'string' ? attrs.class : '';
    const content = typeof component.content === 'string'
        ? component.content.replace(/<[^>]+>/g, ' ').trim()
        : '';
    return (
        component.name
        ?? readableType(component.type)
        ?? readableType(component.tagName)
        ?? readableClass(className)
        ?? (content ? content.slice(0, 40) : null)
        ?? `Section ${index + 1}`
    );
}

function readableType(value: string | undefined): string | null {
    if (!value || value === 'default') return null;
    return value.replace(/^ap-/, '').replace(/[-_]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function readableClass(value: string): string | null {
    const canvasClass = value.split(/\s+/).find((item) => item.startsWith('ap-') && !item.startsWith('ap-c-'));
    return readableType(canvasClass);
}

export function RevisionPanel({
    pageId,
    channelId,
    hasRevisionHistory,
    refreshKey,
    onRestore,
    onInsertSection,
}: RevisionPanelProps) {
    const [revisions, setRevisions] = useState<Revision[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [restoringRev, setRestoringRev] = useState<number | null>(null);
    const [confirmRevision, setConfirmRevision] = useState<Revision | null>(null);
    const [revisionSections, setRevisionSections] = useState<RevisionSection[]>([]);
    const [revisionProjectData, setRevisionProjectData] = useState<unknown>(null);
    const [revisionJsonUrl, setRevisionJsonUrl] = useState<string | null>(null);
    // Inline rename state
    const [editingRevNum, setEditingRevNum] = useState<number | null>(null);
    const [editingNote, setEditingNote] = useState('');
    const [savingNoteRev, setSavingNoteRev] = useState<number | null>(null);
    const editNoteRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (editingRevNum !== null) editNoteRef.current?.focus();
    }, [editingRevNum]);

    const load = useCallback(() => {
        if (!hasRevisionHistory) return;
        setIsLoading(true);
        apiFetch<Revision[]>(`/api/projects/${pageId}/revisions?channelId=${channelId}`)
            .then(setRevisions)
            .catch((err) => toast.error(`Failed to load history: ${(err as Error).message}`, { duration: Infinity }))
            .finally(() => setIsLoading(false));
    }, [pageId, channelId, hasRevisionHistory]);

    useEffect(() => { load(); }, [load, refreshKey]);

    async function prepareRevision(rev: Revision) {
        setRestoringRev(rev.revision);
        try {
            const result = await apiFetch<{ projectJsonUrl: string }>(
                `/api/projects/${pageId}/revisions/${rev.revision}/restore`,
                {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ channelId }),
                },
            );
            const projectData = await fetch(result.projectJsonUrl).then((r) => r.json());
            setRevisionJsonUrl(result.projectJsonUrl);
            setRevisionProjectData(projectData);
            setRevisionSections(extractRevisionSections(projectData));
            setConfirmRevision(rev);
        } catch (err) {
            toast.error(`Failed to inspect revision: ${(err as Error).message}`, { duration: Infinity });
        } finally {
            setRestoringRev(null);
        }
    }

    function handleRestoreFull() {
        if (!confirmRevision || !revisionJsonUrl) return;
        onRestore(revisionJsonUrl, confirmRevision.revision);
        setConfirmRevision(null);
        setRevisionJsonUrl(null);
        setRevisionProjectData(null);
        setRevisionSections([]);
        toast.success(`Loaded revision ${confirmRevision.revision} as an unpublished draft`);
    }

    function handleInsertSection(section: RevisionSection) {
        if (!confirmRevision) return;
        onInsertSection(section.component, confirmRevision.revision, revisionProjectData);
        setConfirmRevision(null);
        setRevisionJsonUrl(null);
        setRevisionProjectData(null);
        setRevisionSections([]);
        toast.success(`Inserted "${section.label}" from revision ${confirmRevision.revision}`);
    }

    async function saveNote(revNum: number) {
        setSavingNoteRev(revNum);
        try {
            await apiFetch<{ revision: number; note: string | null }>(`/api/projects/${pageId}/revisions/${revNum}`, {
                method: 'PATCH',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ channelId, note: editingNote }),
            });
            setRevisions((prev) =>
                prev.map((r) => r.revision === revNum ? { ...r, note: editingNote.trim() || null } : r),
            );
            setEditingRevNum(null);
        } catch (err) {
            toast.error(`Failed to rename: ${(err as Error).message}`, { duration: Infinity });
        } finally {
            setSavingNoteRev(null);
        }
    }

    return (
        <div>
            {/* Restore dialog modal */}
            {confirmRevision && (
                <RevisionRestoreDialog
                    revision={confirmRevision}
                    sections={revisionSections}
                    onCancel={() => {
                        setConfirmRevision(null);
                        setRevisionJsonUrl(null);
                        setRevisionProjectData(null);
                        setRevisionSections([]);
                    }}
                    onLoadFull={handleRestoreFull}
                    onInsertSection={handleInsertSection}
                />
            )}

            {/* Panel header */}
            <div
                className="flex items-center justify-between px-3 py-2.5"
                style={{ borderBottom: '1px solid var(--editor-border)', background: 'var(--editor-surface-raised)' }}
            >
                <div className="flex items-center gap-1.5">
                    <History size={11} style={{ color: 'var(--editor-text-muted)' }} />
                    <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--editor-text-muted)' }}>
                        History
                    </p>
                </div>
                {hasRevisionHistory && (
                    <button
                        type="button"
                        onClick={load}
                        disabled={isLoading}
                        title="Refresh history"
                        className="rounded p-1 transition disabled:opacity-40"
                        style={{ color: 'var(--editor-text-faint)' }}
                    >
                        <RefreshCw size={11} className={isLoading ? 'animate-spin' : ''} />
                    </button>
                )}
            </div>

            {!hasRevisionHistory ? (
                <div className="m-3 rounded-lg p-3 text-center" style={{ border: '1px solid var(--editor-border)', background: 'var(--editor-surface-raised)' }}>
                    <Lock size={14} className="mx-auto mb-1.5" style={{ color: 'var(--editor-text-faint)' }} />
                    <p className="text-[10px] leading-relaxed" style={{ color: 'var(--editor-text-muted)' }}>
                        Revision history is available on Starter and above.
                    </p>
                    <a
                        href="/billing"
                        onClick={() => sessionStorage.setItem('canvas_billing_returnTo', window.location.pathname + window.location.search)}
                        className="mt-1.5 inline-block text-[10px] hover:underline"
                        style={{ color: 'var(--editor-accent)' }}
                    >
                        Upgrade →
                    </a>
                </div>
            ) : isLoading ? (
                <div className="flex justify-center py-6">
                    <Loader2 size={16} className="animate-spin" style={{ color: 'var(--editor-text-faint)' }} />
                </div>
            ) : revisions.length === 0 ? (
                <p className="px-3 py-4 text-[10px]" style={{ color: 'var(--editor-text-faint)' }}>
                    No history yet. Saved versions appear here.
                </p>
            ) : (
                <ul className="divide-y overflow-y-auto" style={{ borderColor: 'var(--editor-border)', maxHeight: 420 }}>
                    {revisions.map((rev, i) => {
                        const isEditing = editingRevNum === rev.revision;
                        const isSaving = savingNoteRev === rev.revision;
                        const displayLabel = rev.note ?? (i === 0 ? 'Current version' : `Revision ${rev.revision}`);

                        return (
                            <li
                                key={rev.revision}
                                className="group px-3 py-2.5 transition"
                                style={{ borderColor: 'var(--editor-border)' }}
                                onMouseEnter={(e) => { (e.currentTarget as HTMLLIElement).style.background = 'var(--editor-surface-raised)'; }}
                                onMouseLeave={(e) => { (e.currentTarget as HTMLLIElement).style.background = ''; }}
                            >
                                <div className="flex items-start gap-2">
                                    {/* Revision badge */}
                                    <span
                                        className="mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold"
                                        style={{ background: 'var(--editor-surface-hover)', color: 'var(--editor-text-muted)' }}
                                    >
                                        r{rev.revision}
                                    </span>

                                    <div className="min-w-0 flex-1">
                                        {/* Inline rename */}
                                        {isEditing ? (
                                            <div className="flex items-center gap-1">
                                                <input
                                                    ref={editNoteRef}
                                                    type="text"
                                                    value={editingNote}
                                                    onChange={(e) => setEditingNote(e.target.value)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') { e.stopPropagation(); void saveNote(rev.revision); }
                                                        if (e.key === 'Escape') setEditingRevNum(null);
                                                    }}
                                                    maxLength={80}
                                                    placeholder="Label this version…"
                                                    className="flex-1 min-w-0 rounded px-1.5 py-0.5 text-[10px] outline-none"
                                                    style={{
                                                        background: 'var(--editor-surface-raised)',
                                                        border: '1px solid var(--editor-accent)',
                                                        color: 'var(--editor-text)',
                                                    }}
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => void saveNote(rev.revision)}
                                                    disabled={isSaving}
                                                    className="rounded p-0.5 disabled:opacity-40"
                                                    style={{ color: 'var(--editor-accent)' }}
                                                    title="Save label"
                                                >
                                                    {isSaving ? <Loader2 size={10} className="animate-spin" /> : <Check size={10} />}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setEditingRevNum(null)}
                                                    className="rounded p-0.5"
                                                    style={{ color: 'var(--editor-text-faint)' }}
                                                    title="Cancel"
                                                >
                                                    <X size={10} />
                                                </button>
                                            </div>
                                        ) : (
                                            <p
                                                className="truncate text-[10px] font-medium cursor-pointer"
                                                style={{ color: 'var(--editor-text)' }}
                                                title="Double-click to rename"
                                                onDoubleClick={() => {
                                                    setEditingRevNum(rev.revision);
                                                    setEditingNote(rev.note ?? '');
                                                }}
                                            >
                                                {displayLabel}
                                            </p>
                                        )}
                                        <p className="text-[9px] mt-0.5" style={{ color: 'var(--editor-text-faint)' }}>
                                            {formatDate(rev.publishedAt)}
                                        </p>
                                    </div>

                                    {/* Restore button — hidden on the most recent revision */}
                                    {i > 0 && !isEditing && (
                                        <button
                                            onClick={() => { void prepareRevision(rev); }}
                                            disabled={restoringRev !== null}
                                            title={`Restore revision ${rev.revision}`}
                                            className="mt-0.5 shrink-0 rounded p-1 opacity-0 transition group-hover:opacity-100 disabled:opacity-30"
                                            style={{ color: 'var(--editor-text-muted)' }}
                                            onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = 'var(--editor-accent)'; (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-surface-hover)'; }}
                                            onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = 'var(--editor-text-muted)'; (e.currentTarget as HTMLButtonElement).style.background = ''; }}
                                        >
                                            {restoringRev === rev.revision
                                                ? <Loader2 size={11} className="animate-spin" />
                                                : <RotateCcw size={11} />}
                                        </button>
                                    )}
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}

function RevisionRestoreDialog({
    revision,
    sections,
    onCancel,
    onLoadFull,
    onInsertSection,
}: {
    revision: Revision;
    sections: RevisionSection[];
    onCancel: () => void;
    onLoadFull: () => void;
    onInsertSection: (section: RevisionSection) => void;
}) {
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ background: 'rgb(0 0 0 / 0.4)' }}>
            <div
                className="w-full max-w-sm rounded-xl shadow-2xl"
                style={{ background: 'var(--editor-surface)', border: '1px solid var(--editor-border)' }}
            >
                {/* Header */}
                <div
                    className="flex items-start gap-3 px-4 py-4"
                    style={{ borderBottom: '1px solid var(--editor-border)' }}
                >
                    <div
                        className="rounded-lg p-2"
                        style={{ background: 'var(--editor-accent-subtle)', color: 'var(--editor-accent)' }}
                    >
                        <RotateCcw size={16} />
                    </div>
                    <div className="flex-1 min-w-0">
                        <h2 className="text-sm font-semibold" style={{ color: 'var(--editor-text)' }}>
                            Revision {revision.revision}
                        </h2>
                        <p className="mt-0.5 text-[10px]" style={{ color: 'var(--editor-text-muted)' }}>
                            {revision.note ? `"${revision.note}" · ` : ''}{formatDate(revision.publishedAt)}
                        </p>
                        <p className="mt-1.5 text-xs leading-5" style={{ color: 'var(--editor-text-muted)' }}>
                            Load the full old page, or insert one section below the current content. The live page won't change until you save and publish.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onCancel}
                        className="rounded p-1 transition"
                        style={{ color: 'var(--editor-text-faint)' }}
                        title="Close"
                    >
                        <X size={16} />
                    </button>
                </div>

                {/* Actions */}
                <div className="p-4 space-y-2">
                    {/* Load full page */}
                    <button
                        type="button"
                        onClick={onLoadFull}
                        className="flex w-full items-start gap-3 rounded-lg px-3 py-3 text-left transition"
                        style={{ border: '1px solid var(--editor-border)', background: 'var(--editor-surface-raised)' }}
                        onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--editor-accent)'; }}
                        onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--editor-border)'; }}
                    >
                        <RotateCcw size={14} className="mt-0.5 shrink-0" style={{ color: 'var(--editor-accent)' }} />
                        <span>
                            <span className="block text-xs font-semibold" style={{ color: 'var(--editor-text)' }}>Load full revision</span>
                            <span className="block mt-0.5 text-[10px] leading-4" style={{ color: 'var(--editor-text-muted)' }}>
                                Replace the editor with this snapshot as unpublished changes.
                            </span>
                        </span>
                    </button>

                    {/* Insert section */}
                    {sections.length > 0 && (
                        <div>
                            <p className="mb-1.5 text-[9px] font-bold uppercase tracking-widest" style={{ color: 'var(--editor-text-faint)' }}>
                                Insert one section
                            </p>
                            <div className="max-h-48 space-y-1 overflow-y-auto">
                                {sections.map((section, index) => (
                                    <button
                                        key={section.id}
                                        type="button"
                                        onClick={() => onInsertSection(section)}
                                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition"
                                        style={{ border: '1px solid var(--editor-border)', background: 'var(--editor-surface-raised)' }}
                                        onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--editor-accent)'; }}
                                        onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--editor-border)'; }}
                                    >
                                        <Plus size={12} className="shrink-0" style={{ color: 'var(--editor-accent)' }} />
                                        <span className="min-w-0">
                                            <span className="block truncate text-xs font-medium" style={{ color: 'var(--editor-text)' }}>
                                                {section.label}
                                            </span>
                                            <span className="block text-[9px]" style={{ color: 'var(--editor-text-faint)' }}>
                                                Section {index + 1}
                                            </span>
                                        </span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div
                    className="flex justify-end px-4 py-3"
                    style={{ borderTop: '1px solid var(--editor-border)' }}
                >
                    <button
                        type="button"
                        onClick={onCancel}
                        className="rounded px-3 py-1.5 text-xs font-medium transition"
                        style={{ border: '1px solid var(--editor-border)', color: 'var(--editor-text-muted)' }}
                    >
                        Cancel
                    </button>
                </div>
            </div>
        </div>
    );
}
