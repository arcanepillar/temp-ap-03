/**
 * @module client/components/editor/DraftRecoveryModal
 * Recovery prompt for private R2 autosave drafts.
 * Uses --editor-* CSS variables for consistent theming.
 */
import { Clock, FileClock, Trash2, X } from 'lucide-react';

interface DraftRecoveryModalProps {
    savedAt: string;
    size: number;
    isRestoring: boolean;
    isDiscarding: boolean;
    onRestore: () => void;
    onDiscard: () => void;
    onKeepPublished: () => void;
}

function formatBytes(size: number): string {
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function DraftRecoveryModal({
    savedAt,
    size,
    isRestoring,
    isDiscarding,
    onRestore,
    onDiscard,
    onKeepPublished,
}: DraftRecoveryModalProps) {
    const savedDate = new Date(savedAt);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ background: 'rgb(0 0 0 / 0.5)' }}>
            <div
                className="w-full max-w-md rounded-xl shadow-2xl"
                style={{ background: 'var(--editor-surface)', border: '1px solid var(--editor-border)' }}
            >
                <div
                    className="flex items-start gap-3 px-4 py-4"
                    style={{ borderBottom: '1px solid var(--editor-border)' }}
                >
                    <div
                        className="rounded-lg p-2"
                        style={{ background: 'var(--editor-accent-subtle)', color: 'var(--editor-accent)' }}
                    >
                        <FileClock size={18} />
                    </div>
                    <div className="min-w-0 flex-1">
                        <h2 className="text-sm font-semibold" style={{ color: 'var(--editor-text)' }}>Unsaved draft found</h2>
                        <p className="mt-1 text-xs leading-5" style={{ color: 'var(--editor-text-muted)' }}>
                            Canvas saved an unpublished draft for this page. Continue editing that draft, or keep the published version and clear the draft.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onKeepPublished}
                        className="rounded p-1 transition"
                        style={{ color: 'var(--editor-text-faint)' }}
                        title="Close"
                    >
                        <X size={16} />
                    </button>
                </div>

                <div className="px-4 py-4">
                    <div
                        className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs"
                        style={{
                            background: 'var(--editor-surface-raised)',
                            border: '1px solid var(--editor-border)',
                            color: 'var(--editor-text-muted)',
                        }}
                    >
                        <Clock size={14} style={{ color: 'var(--editor-text-faint)' }} />
                        <span>
                            Saved {savedDate.toLocaleString([], {
                                month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
                            })}
                        </span>
                        <span className="ml-auto" style={{ color: 'var(--editor-text-faint)' }}>{formatBytes(size)}</span>
                    </div>
                </div>

                <div
                    className="flex flex-wrap justify-end gap-2 px-4 py-3"
                    style={{ borderTop: '1px solid var(--editor-border)' }}
                >
                    <button
                        type="button"
                        onClick={onDiscard}
                        disabled={isRestoring || isDiscarding}
                        className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50"
                        style={{ border: '1px solid rgb(239 68 68 / 0.4)', color: '#ef4444' }}
                    >
                        <Trash2 size={13} />
                        {isDiscarding ? 'Discarding...' : 'Discard'}
                    </button>
                    <button
                        type="button"
                        onClick={onKeepPublished}
                        disabled={isRestoring || isDiscarding}
                        className="rounded-md px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50"
                        style={{ border: '1px solid var(--editor-border)', color: 'var(--editor-text-muted)' }}
                    >
                        Keep published
                    </button>
                    <button
                        type="button"
                        onClick={onRestore}
                        disabled={isRestoring || isDiscarding}
                        className="rounded-md px-3 py-1.5 text-xs font-medium text-white transition disabled:cursor-not-allowed disabled:opacity-50"
                        style={{ background: 'var(--editor-accent)' }}
                    >
                        {isRestoring ? 'Loading...' : 'Continue draft'}
                    </button>
                </div>
            </div>
        </div>
    );
}
