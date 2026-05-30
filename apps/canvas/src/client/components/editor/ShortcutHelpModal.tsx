/**
 * @module client/components/editor/ShortcutHelpModal
 * Keyboard shortcut reference overlay. Uses --editor-* CSS variables for theming.
 */
import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface ShortcutGroup {
    label: string;
    shortcuts: { keys: string[]; description: string }[];
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
    {
        label: 'File',
        shortcuts: [
            { keys: ['Ctrl', 'S'], description: 'Save & publish' },
            { keys: ['Ctrl', 'K'], description: 'Open command palette' },
        ],
    },
    {
        label: 'Selection',
        shortcuts: [
            { keys: ['Ctrl', 'D'], description: 'Duplicate selected block' },
            { keys: ['Del'], description: 'Delete selected block' },
            { keys: ['Esc'], description: 'Deselect / exit component' },
        ],
    },
    {
        label: 'Reorder',
        shortcuts: [
            { keys: ['Alt', '↑'], description: 'Move block up' },
            { keys: ['Alt', '↓'], description: 'Move block down' },
        ],
    },
    {
        label: 'History',
        shortcuts: [
            { keys: ['Ctrl', 'Z'], description: 'Undo' },
            { keys: ['Ctrl', 'Y'], description: 'Redo' },
        ],
    },
    {
        label: 'Canvas',
        shortcuts: [
            { keys: ['Space', 'Drag'], description: 'Pan canvas' },
            { keys: ['?'], description: 'Show this help' },
        ],
    },
];

interface ShortcutHelpModalProps {
    open: boolean;
    onClose: () => void;
}

export function ShortcutHelpModal({ open, onClose }: ShortcutHelpModalProps) {
    const panelRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        function onKey(e: KeyboardEvent) {
            if (e.key === 'Escape') onClose();
        }
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    if (!open) return null;

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-sm"
            style={{ background: 'rgb(0 0 0 / 0.5)' }}
            onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
            <div
                ref={panelRef}
                className="relative w-120 max-h-[80vh] overflow-y-auto rounded-2xl shadow-2xl"
                style={{ background: 'var(--editor-surface)', border: '1px solid var(--editor-border)' }}
            >
                {/* Header */}
                <div
                    className="flex items-center justify-between px-6 py-4"
                    style={{ borderBottom: '1px solid var(--editor-border)' }}
                >
                    <h2 className="text-sm font-semibold" style={{ color: 'var(--editor-text)' }}>Keyboard Shortcuts</h2>
                    <button
                        onClick={onClose}
                        className="rounded-md p-1 transition"
                        style={{ color: 'var(--editor-text-muted)' }}
                        aria-label="Close shortcuts"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>

                {/* Shortcut groups */}
                <div style={{ borderColor: 'var(--editor-border)' }} className="divide-y">
                    {SHORTCUT_GROUPS.map((group) => (
                        <div key={group.label} className="px-6 py-4">
                            <p
                                className="mb-3 text-[11px] font-bold uppercase tracking-widest"
                                style={{ color: 'var(--editor-text-faint)' }}
                            >
                                {group.label}
                            </p>
                            <ul className="space-y-2.5">
                                {group.shortcuts.map((sc) => (
                                    <li key={sc.description} className="flex items-center justify-between">
                                        <span className="text-sm" style={{ color: 'var(--editor-text-secondary)' }}>
                                            {sc.description}
                                        </span>
                                        <span className="flex items-center gap-1">
                                            {sc.keys.map((k, i) => (
                                                <span key={i} className="flex items-center gap-1">
                                                    <kbd
                                                        className="rounded px-2 py-0.5 font-mono text-[11px]"
                                                        style={{
                                                            background: 'var(--editor-surface-raised)',
                                                            color: 'var(--editor-text)',
                                                            border: '1px solid var(--editor-border-strong)',
                                                        }}
                                                    >
                                                        {k}
                                                    </kbd>
                                                    {i < sc.keys.length - 1 && (
                                                        <span className="text-xs" style={{ color: 'var(--editor-text-faint)' }}>+</span>
                                                    )}
                                                </span>
                                            ))}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                </div>

                {/* Footer */}
                <div
                    className="px-6 py-3"
                    style={{ borderTop: '1px solid var(--editor-border)' }}
                >
                    <p className="text-center text-xs" style={{ color: 'var(--editor-text-faint)' }}>
                        Press{' '}
                        <kbd
                            className="rounded px-1.5 py-0.5 font-mono text-[11px]"
                            style={{ background: 'var(--editor-surface-raised)', color: 'var(--editor-text-muted)', border: '1px solid var(--editor-border)' }}
                        >?</kbd>
                        {' '}or{' '}
                        <kbd
                            className="rounded px-1.5 py-0.5 font-mono text-[11px]"
                            style={{ background: 'var(--editor-surface-raised)', color: 'var(--editor-text-muted)', border: '1px solid var(--editor-border)' }}
                        >Esc</kbd>
                        {' '}to close
                    </p>
                </div>
            </div>
        </div>
    );
}
