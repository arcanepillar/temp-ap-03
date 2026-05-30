/**
 * @module client/components/editor/CommandPalette
 * Cmd/Ctrl+K command palette for the Canvas editor.
 * Uses --editor-* CSS variables for consistent light/dark theming.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Component, Editor as GrapesEditor } from 'grapesjs';
import {
    BookmarkPlus, Copy, Eye, EyeOff, HelpCircle, ImageIcon,
    Lock, Monitor, MousePointer2, Redo2, Save, Search,
    Settings, SlidersHorizontal, Smartphone, Tablet, Trash2, Type, Undo2, Unlock, X,
} from 'lucide-react';

interface CommandPaletteProps {
    editor: GrapesEditor | null;
    open: boolean;
    isDirty: boolean;
    isSaving: boolean;
    onClose: () => void;
    onSave: () => void;
    onPreview: () => void;
    onSaveBlock: () => void;
    onOpenMedia: () => void;
    onShowHelp: () => void;
    /** Opens the Page Options panel in the editor rail (SEO, page name). */
    onOpenPageOptions?: () => void;
    /** Navigates to the Settings screen. */
    onOpenSettings?: () => void;
}

interface PaletteCommand {
    id: string;
    label: string;
    hint: string;
    keywords: string;
    icon: ReactNode;
    disabled?: boolean;
    run: () => void;
}

function selectedLabel(component: Component | null): string {
    if (!component) return 'selection';
    return String(component.get('name') ?? component.get('type') ?? component.get('tagName') ?? 'selection');
}

export function CommandPalette({
    editor, open, isDirty, isSaving,
    onClose, onSave, onPreview, onSaveBlock, onOpenMedia, onShowHelp,
    onOpenPageOptions, onOpenSettings,
}: CommandPaletteProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [query, setQuery] = useState('');
    const [activeIndex, setActiveIndex] = useState(0);
    const [selected, setSelected] = useState<Component | null>(null);
    const [undoState, setUndoState] = useState({ canUndo: false, canRedo: false });
    const [isLocked, setIsLocked] = useState(false);
    const [isHidden, setIsHidden] = useState(false);

    useEffect(() => {
        if (!editor) return;
        function sync() {
            const sel = editor!.getSelected() ?? null;
            setSelected(sel);
            setIsLocked(Boolean(sel?.get('locked')));
            setIsHidden(sel?.get('visibility') === 'hidden');
            setUndoState({ canUndo: editor!.UndoManager.hasUndo(), canRedo: editor!.UndoManager.hasRedo() });
        }
        sync();
        editor.on('component:selected component:deselected change undo redo', sync);
        return () => { editor.off('component:selected component:deselected change undo redo', sync); };
    }, [editor]);

    useEffect(() => {
        if (!open) return;
        setQuery('');
        setActiveIndex(0);
        window.setTimeout(() => inputRef.current?.focus(), 0);
    }, [open]);

    const commands = useMemo<PaletteCommand[]>(() => {
        const parent = selected?.parent() ?? null;
        const label = selectedLabel(selected);
        return [
            { id: 'save', label: 'Save & Publish', hint: isDirty ? 'Publish current page changes' : 'No unpublished changes', keywords: 'save publish', icon: <Save size={15} />, disabled: !isDirty || isSaving, run: onSave },
            { id: 'preview', label: 'Preview Page', hint: 'Open the live storefront page', keywords: 'preview view storefront', icon: <Eye size={15} />, run: onPreview },
            { id: 'media', label: 'Open Media Library', hint: 'Browse uploaded store media', keywords: 'media image asset library', icon: <ImageIcon size={15} />, run: onOpenMedia },
            { id: 'save-block', label: 'Save Selection as Block', hint: selected ? `Create reusable block from ${label}` : 'Select an element first', keywords: 'save block reusable component', icon: <BookmarkPlus size={15} />, disabled: !selected, run: onSaveBlock },
            { id: 'undo', label: 'Undo', hint: 'Step back one edit', keywords: 'undo history', icon: <Undo2 size={15} />, disabled: !undoState.canUndo, run: () => editor?.UndoManager.undo() },
            { id: 'redo', label: 'Redo', hint: 'Restore the next edit', keywords: 'redo history', icon: <Redo2 size={15} />, disabled: !undoState.canRedo, run: () => editor?.UndoManager.redo() },
            { id: 'desktop', label: 'Switch to Desktop', hint: 'Use desktop canvas width', keywords: 'device desktop responsive', icon: <Monitor size={15} />, run: () => editor?.Devices.select('Desktop') },
            { id: 'tablet', label: 'Switch to Tablet', hint: 'Use tablet canvas width', keywords: 'device tablet responsive', icon: <Tablet size={15} />, run: () => editor?.Devices.select('Tablet') },
            { id: 'mobile', label: 'Switch to Mobile', hint: 'Use mobile canvas width', keywords: 'device mobile responsive', icon: <Smartphone size={15} />, run: () => editor?.Devices.select('Mobile') },
            { id: 'duplicate', label: 'Duplicate Selection', hint: selected ? `Duplicate ${label}` : 'Select an element first', keywords: 'duplicate clone copy component', icon: <Copy size={15} />, disabled: !selected, run: () => editor?.runCommand('tlb-clone') },
            { id: 'delete', label: 'Delete Selection', hint: selected ? `Remove ${label}` : 'Select an element first', keywords: 'delete remove component', icon: <Trash2 size={15} />, disabled: !selected, run: () => editor?.runCommand('core:component-delete') },
            { id: 'parent', label: 'Select Parent', hint: parent ? `Move selection to ${selectedLabel(parent)}` : 'No parent available', keywords: 'select parent up layer', icon: <MousePointer2 size={15} />, disabled: !parent, run: () => { if (parent) editor?.select(parent); } },
            // Layer controls — lock prevents canvas selection; hide removes from storefront output.
            {
                id: 'lock',
                label: isLocked ? `Unlock ${label}` : `Lock ${label}`,
                hint: isLocked ? 'Allow selecting this element again' : 'Prevent accidental selection',
                keywords: 'lock unlock freeze layer',
                icon: isLocked ? <Unlock size={15} /> : <Lock size={15} />,
                disabled: !selected,
                run: () => { selected?.set('locked', !selected.get('locked')); },
            },
            {
                id: 'toggle-visibility',
                label: isHidden ? `Show ${label}` : `Hide ${label}`,
                hint: isHidden ? 'Make this element visible' : 'Hide from canvas and published output',
                keywords: 'show hide visibility eye layer',
                icon: isHidden ? <Eye size={15} /> : <EyeOff size={15} />,
                disabled: !selected,
                run: () => { selected?.set('visibility', isHidden ? '' : 'hidden'); },
            },
            {
                id: 'rename-layer',
                label: `Rename ${label}`,
                hint: 'Set a friendly name for this layer in the navigator',
                keywords: 'rename layer name label',
                icon: <Type size={15} />,
                disabled: !selected,
                run: () => {
                    const current = String(selected?.get('name') ?? '');
                    const next = window.prompt('Layer name', current);
                    if (next !== null && next !== current) selected?.set('name', next);
                },
            },
            {
                id: 'open-page-options',
                label: 'Page Options',
                hint: 'Edit page name, SEO settings',
                keywords: 'page options settings seo name',
                icon: <SlidersHorizontal size={15} />,
                run: () => onOpenPageOptions?.(),
            },
            {
                id: 'open-settings',
                label: 'Open Settings',
                hint: 'Brand colors, fonts, design tokens',
                keywords: 'settings brand color font design tokens',
                icon: <Settings size={15} />,
                run: () => { if (onOpenSettings) { onOpenSettings(); } else { window.location.href = '/settings'; } },
            },
            { id: 'help', label: 'Show Keyboard Shortcuts', hint: 'Open shortcut reference', keywords: 'help keyboard shortcuts', icon: <HelpCircle size={15} />, run: onShowHelp },
        ];
    }, [editor, isDirty, isHidden, isLocked, isSaving, onOpenMedia, onOpenPageOptions, onOpenSettings, onPreview, onSave, onSaveBlock, onShowHelp, selected, undoState.canRedo, undoState.canUndo]);

    const filtered = commands.filter((cmd) => {
        const hay = `${cmd.label} ${cmd.hint} ${cmd.keywords}`.toLowerCase();
        return query.trim().toLowerCase().split(/\s+/).every((p) => hay.includes(p));
    });
    const activeCommand = filtered[activeIndex];

    useEffect(() => { setActiveIndex(0); }, [query]);

    function runCommand(cmd: PaletteCommand | undefined) {
        if (!cmd || cmd.disabled) return;
        onClose();
        cmd.run();
    }

    if (!open) return null;

    return (
        <div
            className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh] backdrop-blur-sm"
            style={{ background: 'rgb(0 0 0 / 0.5)' }}
            onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
            <div
                className="w-full max-w-xl overflow-hidden rounded-xl shadow-2xl"
                style={{ background: 'var(--editor-surface)', border: '1px solid var(--editor-border)' }}
            >
                {/* Search input */}
                <div
                    className="flex items-center gap-3 px-3 py-2"
                    style={{ borderBottom: '1px solid var(--editor-border)' }}
                >
                    <Search size={16} className="shrink-0" style={{ color: 'var(--editor-text-faint)' }} />
                    <input
                        ref={inputRef}
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Escape') onClose();
                            if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIndex((i) => Math.min(i + 1, filtered.length - 1)); }
                            if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIndex((i) => Math.max(i - 1, 0)); }
                            if (e.key === 'Enter') { e.preventDefault(); runCommand(activeCommand); }
                        }}
                        placeholder="Search commands…"
                        className="h-10 flex-1 bg-transparent text-sm outline-none"
                        style={{ color: 'var(--editor-text)' }}
                    />
                    <button
                        type="button"
                        onClick={onClose}
                        title="Close"
                        className="rounded p-1 transition"
                        style={{ color: 'var(--editor-text-faint)' }}
                    >
                        <X size={16} />
                    </button>
                </div>

                {/* Results */}
                <div className="max-h-96 overflow-y-auto p-2">
                    {filtered.length === 0 ? (
                        <p className="px-3 py-8 text-center text-xs" style={{ color: 'var(--editor-text-faint)' }}>
                            No commands found
                        </p>
                    ) : (
                        filtered.map((cmd, index) => (
                            <button
                                key={cmd.id}
                                type="button"
                                disabled={cmd.disabled}
                                onMouseEnter={() => setActiveIndex(index)}
                                onClick={() => runCommand(cmd)}
                                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition disabled:cursor-not-allowed"
                                style={{
                                    background: index === activeIndex ? 'var(--editor-surface-raised)' : 'transparent',
                                    opacity: cmd.disabled ? 0.45 : 1,
                                }}
                            >
                                <span
                                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded"
                                    style={{ background: 'var(--editor-surface-hover)', color: 'var(--editor-text-muted)' }}
                                >
                                    {cmd.icon}
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-xs font-medium" style={{ color: 'var(--editor-text)' }}>
                                        {cmd.label}
                                    </span>
                                    <span className="mt-0.5 block truncate text-[10px]" style={{ color: 'var(--editor-text-faint)' }}>
                                        {cmd.hint}
                                    </span>
                                </span>
                            </button>
                        ))
                    )}
                </div>
            </div>
        </div>
    );
}
