/**
 * @module client/components/editor/Toolbar
 * Canvas editor toolbar — save, preview, undo/redo, device toggle, publish state.
 *
 * Lives above the GrapesJS editor canvas. GrapesJS device manager and undo/redo
 * are driven via the editor instance ref passed from EditorPage.
 *
 * Styling uses CSS variables (--editor-*) defined in globals.css so the accent
 * color and surface palette can be swapped without touching this file.
 */
import { useState, useEffect } from 'react';
import type { Editor as GrapesEditor } from 'grapesjs';
import {
    AlertCircle,
    CheckCircle2,
    Cloud,
    Eye,
    Gauge,
    Loader2,
    Monitor,
    Tablet,
    Smartphone,
    Undo2,
    Redo2,
    Save,
    ChevronLeft,
    RefreshCw,
    RotateCcw,
    BookmarkPlus,
    Search,
    Trash2,
} from 'lucide-react';
import { ThemeToggle } from '../ThemeToggle';

interface ToolbarProps {
    editor: GrapesEditor | null;
    isSaving: boolean;
    lastSaved: Date | null;
    isDirty: boolean;
    /** Called with an optional revision label — stored as the PageRevision note. */
    onSave: (note?: string) => void;
    onPreview: () => void;
    onReload: () => void;
    onBack: () => void;
    onClearPage?: () => void;
    pageName: string;
    /** ISO date string of the last time BC product data was baked into this page. */
    lastPublishedAt?: string | null;
    /** Called when the merchant clicks "Refresh data" on a product page. */
    onRefresh?: () => void;
    isRefreshing?: boolean;
    /** Called when the merchant clicks "Save as block" — opens the SaveBlockModal. */
    onSaveBlock?: () => void;
    onDiscardDraft?: () => void;
    /** True while the editor is writing an unpublished autosave draft. */
    isAutosaving?: boolean;
    /** Last successful private draft write, separate from published saves. */
    lastAutosavedAt?: Date | null;
    /** Latest publish-time quality score stored with the page project. */
    qualityScore?: number;
    /** Opens the Cmd/Ctrl+K command palette. */
    onShowCommandPalette?: () => void;
}

type DeviceName = 'Desktop' | 'Tablet' | 'Mobile';

const DEVICES: { name: DeviceName; icon: React.ReactNode; label: string }[] = [
    { name: 'Desktop', icon: <Monitor size={15} />, label: 'Desktop' },
    { name: 'Tablet', icon: <Tablet size={15} />, label: 'Tablet' },
    { name: 'Mobile', icon: <Smartphone size={15} />, label: 'Mobile' },
];

/**
 * Returns the platform-appropriate modifier prefix.
 * GrapesJS itself uses Ctrl on all platforms, so we show Ctrl everywhere
 * rather than ⌘ to avoid misleading Mac users about which key actually works.
 */
function shortcut(key: string): string {
    return `Ctrl+${key}`;
}

export function Toolbar({
    editor,
    isSaving,
    lastSaved,
    isDirty,
    onSave,
    onPreview,
    onReload,
    onBack,
    onClearPage,
    pageName,
    lastPublishedAt,
    onRefresh,
    isRefreshing,
    onSaveBlock,
    onDiscardDraft,
    isAutosaving,
    lastAutosavedAt,
    qualityScore,
    onShowCommandPalette,
}: ToolbarProps) {
    const [revisionNote, setRevisionNote] = useState('');
    // Re-render when undo/redo availability changes so the buttons disable correctly.
    const [undoState, setUndoState] = useState({ canUndo: false, canRedo: false });
    const currentDevice = editor?.Devices.getSelected()?.get('name') ?? 'Desktop';

    useEffect(() => {
        if (!editor) return;
        function syncUndo() {
            setUndoState({
                canUndo: editor!.UndoManager.hasUndo(),
                canRedo: editor!.UndoManager.hasRedo(),
            });
        }
        // GrapesJS fires 'change' on every model mutation — also fires after undo/redo.
        editor.on('change undo redo', syncUndo);
        return () => { editor.off('change undo redo', syncUndo); };
    }, [editor]);

    function setDevice(name: DeviceName) {
        editor?.Devices.select(name);
    }

    function undo() {
        editor?.UndoManager.undo();
    }

    function redo() {
        editor?.UndoManager.redo();
    }

    return (
        <div
            className="flex h-11 shrink-0 items-center gap-2 px-3"
            style={{
                background: 'var(--editor-surface)',
                borderBottom: '1px solid var(--editor-border)',
            }}
        >
            {/* Back to page picker */}
            <button
                onClick={onBack}
                className="flex items-center gap-1 rounded px-2 py-1 text-xs transition"
                style={{ color: 'var(--editor-text-muted)' }}
                onMouseEnter={(e) => {
                    (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-surface-raised)';
                    (e.currentTarget as HTMLButtonElement).style.color = 'var(--editor-text)';
                }}
                onMouseLeave={(e) => {
                    (e.currentTarget as HTMLButtonElement).style.background = '';
                    (e.currentTarget as HTMLButtonElement).style.color = 'var(--editor-text-muted)';
                }}
                title="Back to pages"
            >
                <ChevronLeft size={14} />
                Pages
            </button>

            <span
                className="max-w-44 truncate text-xs font-medium"
                style={{ color: 'var(--editor-text-secondary)' }}
                title={pageName}
            >
                {pageName}
            </span>

            <div className="flex-1" />

            {/* Undo / Redo */}
            <div className="flex items-center gap-0.5">
                <ToolbarButton onClick={undo} title={`Undo (${shortcut('Z')})`} disabled={!undoState.canUndo}>
                    <Undo2 size={14} />
                </ToolbarButton>
                <ToolbarButton onClick={redo} title={`Redo (${shortcut('Y')})`} disabled={!undoState.canRedo}>
                    <Redo2 size={14} />
                </ToolbarButton>
            </div>

            <Divider />

            {/* Device toggle */}
            <div
                className="flex items-center overflow-hidden rounded-md"
                style={{ border: '1px solid var(--editor-border-strong)' }}
            >
                {DEVICES.map(({ name, icon, label }) => (
                    <button
                        key={name}
                        onClick={() => setDevice(name)}
                        title={label}
                        className="px-2 py-1 transition"
                        style={
                            currentDevice === name
                                ? { background: 'var(--editor-surface-hover)', color: 'var(--editor-text)' }
                                : { color: 'var(--editor-text-muted)' }
                        }
                        onMouseEnter={(e) => {
                            if (currentDevice !== name) {
                                (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-surface-raised)';
                                (e.currentTarget as HTMLButtonElement).style.color = 'var(--editor-text)';
                            }
                        }}
                        onMouseLeave={(e) => {
                            if (currentDevice !== name) {
                                (e.currentTarget as HTMLButtonElement).style.background = '';
                                (e.currentTarget as HTMLButtonElement).style.color = 'var(--editor-text-muted)';
                            }
                        }}
                    >
                        {icon}
                    </button>
                ))}
            </div>

            <Divider />

            {/* Theme toggle — light / system / dark */}
            <ThemeToggle />

            <Divider />

            {onShowCommandPalette && (
                <ToolbarButton onClick={onShowCommandPalette} title={`Command palette (${shortcut('K')})`}>
                    <Search size={14} />
                    <span className="text-xs">Commands</span>
                </ToolbarButton>
            )}

            {typeof qualityScore === 'number' && (
                <QualityBadge score={qualityScore} />
            )}

            <ToolbarButton onClick={onPreview} title="Preview page on storefront">
                <Eye size={14} />
                <span className="text-xs">Preview</span>
            </ToolbarButton>

            <ToolbarButton onClick={onReload} title="Reload from last published version">
                <RotateCcw size={14} />
                <span className="text-xs">Reload</span>
            </ToolbarButton>

            {/* Clear page — guarded by onClearPage prop so EditorPage controls confirmation */}
            {onClearPage && (
                <ToolbarButton onClick={onClearPage} title="Clear entire page">
                    <Trash2 size={14} />
                    <span className="text-xs">Clear</span>
                </ToolbarButton>
            )}

            {onDiscardDraft && (
                <ToolbarButton onClick={onDiscardDraft} title="Discard private saved draft">
                    <Trash2 size={14} />
                    <span className="text-xs">Draft</span>
                </ToolbarButton>
            )}

            {onSaveBlock && (
                <ToolbarButton onClick={onSaveBlock} title="Save selected component as a reusable block">
                    <BookmarkPlus size={14} />
                    <span className="text-xs">Save block</span>
                </ToolbarButton>
            )}

            {onRefresh && (
                <>
                    <Divider />
                    <div className="flex items-center gap-1.5">
                        {lastPublishedAt && (
                            <span
                                className="text-xs"
                                style={{ color: 'var(--editor-text-faint)' }}
                                title="BC product data was baked at this time"
                            >
                                Synced {new Date(lastPublishedAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                            </span>
                        )}
                        <button
                            onClick={onRefresh}
                            disabled={isRefreshing || isSaving}
                            title="Re-fetch BC product data and re-publish"
                            className="flex items-center gap-1 rounded px-2 py-1 text-xs transition disabled:cursor-not-allowed disabled:opacity-50"
                            style={{ color: 'var(--editor-text-muted)' }}
                        >
                            <RefreshCw size={13} className={isRefreshing ? 'animate-spin' : ''} />
                            {isRefreshing ? 'Refreshing…' : 'Refresh data'}
                        </button>
                    </div>
                </>
            )}

            <PublishStatePill
                isDirty={isDirty}
                isSaving={isSaving}
                isAutosaving={isAutosaving}
                lastSaved={lastSaved}
                lastAutosavedAt={lastAutosavedAt}
                lastPublishedAt={lastPublishedAt}
            />

            {/* Optional revision label — visible only when there are unsaved changes */}
            {isDirty && !isSaving && (
                <input
                    type="text"
                    value={revisionNote}
                    onChange={(e) => setRevisionNote(e.target.value)}
                    placeholder="Label this version…"
                    maxLength={60}
                    className="w-36 rounded-md px-2 py-1 text-xs outline-none transition"
                    style={{
                        background: 'var(--editor-surface-raised)',
                        border: '1px solid var(--editor-border-strong)',
                        color: 'var(--editor-text)',
                    }}
                    onFocus={(e) => {
                        e.currentTarget.style.borderColor = 'var(--editor-accent)';
                        e.currentTarget.style.boxShadow = '0 0 0 1px var(--editor-accent-subtle)';
                    }}
                    onBlur={(e) => {
                        e.currentTarget.style.borderColor = 'var(--editor-border-strong)';
                        e.currentTarget.style.boxShadow = '';
                    }}
                />
            )}

            {/* Save & Publish button */}
            <button
                onClick={() => {
                    onSave(revisionNote.trim() || undefined);
                    setRevisionNote('');
                }}
                disabled={isSaving || !isDirty}
                className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-50"
                style={{ background: isSaving || !isDirty ? 'var(--editor-accent)' : 'var(--editor-accent)' }}
                onMouseEnter={(e) => {
                    if (!isSaving && isDirty) (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-accent-hover)';
                }}
                onMouseLeave={(e) => {
                    (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-accent)';
                }}
            >
                {isSaving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                {isSaving ? 'Saving…' : 'Save & Publish'}
            </button>
        </div>
    );
}

/**
 * Presents the editor's save state as one stable toolbar pill.
 * Merchants need to distinguish published BigCommerce content from private
 * autosave drafts, so the label avoids the ambiguous word "saved" by itself.
 *
 * The pill has a fixed min-width so the toolbar doesn't reflow when the text
 * changes (e.g. from "Published 2:30" to "Draft saved 2:30").
 */
function PublishStatePill({
    isDirty,
    isSaving,
    isAutosaving,
    lastSaved,
    lastAutosavedAt,
    lastPublishedAt,
}: {
    isDirty: boolean;
    isSaving: boolean;
    isAutosaving?: boolean;
    lastSaved: Date | null;
    lastAutosavedAt?: Date | null;
    lastPublishedAt?: string | null;
}) {
    const publishedDate = lastSaved ?? (lastPublishedAt ? new Date(lastPublishedAt) : null);
    const publishedLabel = publishedDate && !Number.isNaN(publishedDate.getTime())
        ? `Published ${formatTime(publishedDate)}`
        : 'Published';

    if (isSaving) {
        return (
            <StatusPill tone="active" title="Publishing changes to BigCommerce">
                <Loader2 size={12} className="animate-spin" />
                Publishing…
            </StatusPill>
        );
    }

    if (isDirty) {
        const draftLabel = lastAutosavedAt ? `Draft ${formatTime(lastAutosavedAt)}` : 'Unsaved changes';
        return (
            <StatusPill
                tone="warning"
                title={
                    isAutosaving
                        ? 'Auto-saving draft…'
                        : 'Changes exist only in the editor until Save & Publish completes'
                }
            >
                {isAutosaving
                    ? <Loader2 size={12} className="animate-spin" />
                    : lastAutosavedAt
                        ? <Cloud size={12} />
                        : <AlertCircle size={12} />
                }
                {isAutosaving ? 'Saving…' : draftLabel}
            </StatusPill>
        );
    }

    return (
        <StatusPill tone="success" title="The editor matches the latest published BigCommerce page">
            <CheckCircle2 size={12} />
            {publishedLabel}
        </StatusPill>
    );
}

/** Shared shell for compact toolbar status labels with fixed width to prevent reflow. */
function StatusPill({
    children,
    tone,
    title,
}: {
    children: React.ReactNode;
    tone: 'active' | 'success' | 'warning';
    title: string;
}) {
    const styles: Record<string, React.CSSProperties> = {
        active: { border: '1px solid rgb(99 102 241 / 0.3)', background: 'rgb(99 102 241 / 0.08)', color: '#4f46e5' },
        success: { border: '1px solid rgb(16 185 129 / 0.3)', background: 'rgb(16 185 129 / 0.08)', color: '#059669' },
        warning: { border: '1px solid rgb(245 158 11 / 0.3)', background: 'rgb(245 158 11 / 0.08)', color: '#d97706' },
    };

    return (
        <span
            className="inline-flex min-w-30 items-center gap-1 truncate rounded-md px-2 py-1 text-xs"
            style={styles[tone]}
            title={title}
        >
            {children}
        </span>
    );
}

/** Quality score badge — color shifts with score. */
function QualityBadge({ score }: { score: number }) {
    const style: React.CSSProperties =
        score >= 90
            ? { border: '1px solid rgb(16 185 129 / 0.3)', color: '#059669' }
            : score >= 75
                ? { border: '1px solid rgb(99 102 241 / 0.3)', color: '#4f46e5' }
                : { border: '1px solid rgb(245 158 11 / 0.3)', color: '#d97706' };

    return (
        <span
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs"
            style={style}
            title="Latest publish quality score"
        >
            <Gauge size={13} />
            {score}
        </span>
    );
}

/** Vertical divider between toolbar groups. */
function Divider() {
    return (
        <div
            className="h-5 w-px shrink-0"
            style={{ background: 'var(--editor-border-strong)' }}
        />
    );
}

function ToolbarButton({
    children,
    onClick,
    title,
    disabled,
}: {
    children: React.ReactNode;
    onClick: () => void;
    title?: string;
    disabled?: boolean;
}) {
    return (
        <button
            onClick={onClick}
            title={title}
            disabled={disabled}
            className="flex items-center gap-1 rounded px-2 py-1 transition disabled:cursor-not-allowed disabled:opacity-40"
            style={{ color: 'var(--editor-text-muted)' }}
            onMouseEnter={(e) => {
                if (!disabled) {
                    (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-surface-raised)';
                    (e.currentTarget as HTMLButtonElement).style.color = 'var(--editor-text)';
                }
            }}
            onMouseLeave={(e) => {
                (e.currentTarget as HTMLButtonElement).style.background = '';
                (e.currentTarget as HTMLButtonElement).style.color = 'var(--editor-text-muted)';
            }}
        >
            {children}
        </button>
    );
}

/** Formats toolbar timestamps tersely so the editor controls do not overflow. */
function formatTime(date: Date): string {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
