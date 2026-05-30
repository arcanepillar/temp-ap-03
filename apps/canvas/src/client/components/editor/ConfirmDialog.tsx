/**
 * @module client/components/editor/ConfirmDialog
 * Shared confirmation modal for editor actions that discard data or make
 * irreversible library changes. Uses --editor-* CSS variables for theming.
 */
import { useCallback, useState } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';

interface ConfirmOptions {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    tone?: 'default' | 'danger';
}

interface PendingConfirm {
    options: ConfirmOptions;
    resolve: (value: boolean) => void;
}

/** Promise-based confirmation API for components that need linear async flows. */
export function useConfirmDialog() {
    const [pending, setPending] = useState<PendingConfirm | null>(null);

    const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => {
        setPending({ options, resolve });
    }), []);

    const close = useCallback((value: boolean) => {
        setPending((current) => {
            current?.resolve(value);
            return null;
        });
    }, []);

    const dialog = pending
        ? (
            <ConfirmDialog
                {...pending.options}
                onCancel={() => close(false)}
                onConfirm={() => close(true)}
            />
        )
        : null;

    return { confirm, dialog };
}

/** Renders a compact, accessible confirmation prompt over the editor shell. */
function ConfirmDialog({
    title,
    message,
    confirmLabel = 'Continue',
    cancelLabel = 'Cancel',
    tone = 'default',
    onCancel,
    onConfirm,
}: ConfirmOptions & {
    onCancel: () => void;
    onConfirm: () => void;
}) {
    const isDanger = tone === 'danger';

    return (
        <div className="fixed inset-0 z-70 flex items-center justify-center px-4" style={{ background: 'rgb(0 0 0 / 0.5)' }}>
            <div
                className="w-full max-w-sm rounded-xl shadow-2xl"
                style={{ background: 'var(--editor-surface)', border: '1px solid var(--editor-border)' }}
            >
                <div
                    className="flex items-start gap-3 px-4 py-4"
                    style={{ borderBottom: '1px solid var(--editor-border)' }}
                >
                    <div
                        className="rounded-lg p-2"
                        style={isDanger
                            ? { background: 'rgb(239 68 68 / 0.12)', color: '#ef4444' }
                            : { background: 'rgb(245 158 11 / 0.12)', color: '#d97706' }
                        }
                    >
                        {isDanger ? <Trash2 size={18} /> : <AlertTriangle size={18} />}
                    </div>
                    <div className="min-w-0 flex-1">
                        <h2 className="text-sm font-semibold" style={{ color: 'var(--editor-text)' }}>{title}</h2>
                        <p className="mt-1 text-xs leading-5" style={{ color: 'var(--editor-text-muted)' }}>{message}</p>
                    </div>
                    <button
                        type="button"
                        onClick={onCancel}
                        title="Close"
                        className="rounded p-1 transition"
                        style={{ color: 'var(--editor-text-faint)' }}
                    >
                        <X size={16} />
                    </button>
                </div>
                <div className="flex justify-end gap-2 px-4 py-3">
                    <button
                        type="button"
                        onClick={onCancel}
                        className="rounded-md px-3 py-1.5 text-xs font-medium transition"
                        style={{ border: '1px solid var(--editor-border)', color: 'var(--editor-text-muted)' }}
                    >
                        {cancelLabel}
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        className="rounded-md px-3 py-1.5 text-xs font-medium text-white transition"
                        style={{ background: isDanger ? '#dc2626' : 'var(--editor-accent)' }}
                    >
                        {confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    );
}
