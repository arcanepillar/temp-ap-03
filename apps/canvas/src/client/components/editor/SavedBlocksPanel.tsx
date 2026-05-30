/**
 * @module client/components/editor/SavedBlocksPanel
 * Dedicated panel for merchant-saved reusable blocks ("My Blocks").
 *
 * Extracted from BlockPanel so it can live in its own rail icon slot, keeping
 * the main block library focused on canonical blocks while saved sections get
 * a dedicated home. Merchants access it via the Bookmark icon in EditorRail.
 *
 * Styling uses --editor-* CSS variables from globals.css.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Editor as GrapesEditor, Block } from 'grapesjs';
import { Bookmark, Loader2, Trash2 } from 'lucide-react';
import { useConfirmDialog } from './ConfirmDialog';

interface SavedBlocksPanelProps {
    editor: GrapesEditor | null;
    /** Incrementing version token — bumped by EditorPage when a new custom block is saved. */
    customBlockVersion?: number;
}

interface CustomBlockRecord {
    id: number;
    name: string;
    thumbnail: string | null;
    componentJsonUrl: string;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(path, init);
    if (!res.ok) {
        const body = await res.json().catch(() => ({ message: res.statusText })) as { message?: string };
        throw new Error(body.message ?? `HTTP ${res.status}`);
    }
    return res.json() as Promise<T>;
}

export function SavedBlocksPanel({ editor, customBlockVersion = 0 }: SavedBlocksPanelProps) {
    const { confirm, dialog: confirmDialog } = useConfirmDialog();
    const [customBlocks, setCustomBlocks] = useState<CustomBlockRecord[]>([]);
    const [deletingId, setDeletingId] = useState<number | null>(null);
    // Track which custom block IDs have been registered in GrapesJS to avoid duplicates.
    const registeredCustomBlockIds = useRef<Set<number>>(new Set());

    const loadCustomBlocks = useCallback(async () => {
        if (!editor) return;
        try {
            const blocks = await apiFetch<CustomBlockRecord[]>('/api/custom-blocks');
            setCustomBlocks(blocks);

            for (const cb of blocks) {
                const gjsId = `custom-${cb.id}`;
                if (registeredCustomBlockIds.current.has(cb.id)) continue;

                // Fetch the component JSON so GrapesJS can instantiate it on drop.
                const componentJson = await fetch(cb.componentJsonUrl).then((r) => r.json());
                editor.Blocks.add(gjsId, {
                    label: cb.name,
                    category: 'My Blocks',
                    content: componentJson as Parameters<typeof editor.Blocks.add>[1]['content'],
                    media: cb.thumbnail
                        ? `<img src="${cb.thumbnail}" style="width:40px;height:40px;object-fit:cover;border-radius:4px" />`
                        : '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>',
                });
                registeredCustomBlockIds.current.add(cb.id);
            }
        } catch {
            // Silently fail — custom blocks are non-critical, editor still works.
        }
    }, [editor]);

    useEffect(() => { void loadCustomBlocks(); }, [loadCustomBlocks, customBlockVersion]);

    async function handleDelete(id: number, name: string) {
        const ok = await confirm({
            title: 'Delete reusable block?',
            message: `Delete "${name}"? This cannot be undone.`,
            confirmLabel: 'Delete block',
            tone: 'danger',
        });
        if (!ok) return;
        setDeletingId(id);
        try {
            await apiFetch(`/api/custom-blocks/${id}`, { method: 'DELETE' });
            editor?.Blocks.remove(`custom-${id}`);
            registeredCustomBlockIds.current.delete(id);
            setCustomBlocks((prev) => prev.filter((b) => b.id !== id));
        } catch {
            // Ignore — UI will stay consistent on next reload.
        } finally {
            setDeletingId(null);
        }
    }

    function startDrag(e: React.MouseEvent, block: Block) {
        if (e.button !== 0) return;
        const blockId = String(block.get('id') ?? '');
        if (!blockId) return;
        // Saved blocks are also rendered in #canvas-block-panel by GrapesJS.
        const target = document.querySelector<HTMLElement>(
            `#canvas-block-panel [data-gjs-block-id="${CSS.escape(blockId)}"]`,
        );
        if (!target) return;
        target.dispatchEvent(new MouseEvent('mousedown', {
            bubbles: true,
            cancelable: true,
            clientX: e.clientX,
            clientY: e.clientY,
            button: 0,
        }));
    }

    return (
        <div className="flex h-full flex-col" style={{ background: 'var(--editor-surface)' }}>
            {confirmDialog}

            {/* Header */}
            <div
                className="flex items-center gap-2 px-3 py-2.5"
                style={{ borderBottom: '1px solid var(--editor-border)', background: 'var(--editor-surface-raised)' }}
            >
                <Bookmark size={13} style={{ color: 'var(--editor-accent)' }} />
                <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--editor-text-muted)' }}>
                    My Blocks
                </p>
            </div>

            <div className="flex-1 overflow-y-auto p-2">
                {customBlocks.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-3 px-4 py-10 text-center">
                        <div
                            className="flex h-10 w-10 items-center justify-center rounded-full"
                            style={{ background: 'var(--editor-surface-raised)' }}
                        >
                            <Bookmark size={18} style={{ color: 'var(--editor-text-faint)' }} />
                        </div>
                        <p className="text-xs" style={{ color: 'var(--editor-text-muted)' }}>
                            No saved blocks yet.
                        </p>
                        <p className="text-[10px] leading-5" style={{ color: 'var(--editor-text-faint)' }}>
                            Select any element in the editor and click{' '}
                            <span style={{ color: 'var(--editor-text-secondary)' }}>Save block</span>{' '}
                            in the toolbar to save it here for reuse.
                        </p>
                    </div>
                ) : (
                    <div className="grid grid-cols-2 gap-1.5">
                        {customBlocks.map((cb) => {
                            const gjsBlock = editor?.Blocks.get(`custom-${cb.id}`);
                            return gjsBlock ? (
                                <SavedBlockItem
                                    key={cb.id}
                                    block={gjsBlock}
                                    isDeleting={deletingId === cb.id}
                                    onMouseDown={(e) => startDrag(e, gjsBlock)}
                                    onDelete={() => handleDelete(cb.id, cb.name)}
                                />
                            ) : null;
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}

function SavedBlockItem({
    block,
    isDeleting,
    onMouseDown,
    onDelete,
}: {
    block: Block;
    isDeleting: boolean;
    onMouseDown: (e: React.MouseEvent) => void;
    onDelete: () => void;
}) {
    const label = block.get('label') ?? 'Block';
    const media = block.get('media') as string | undefined;

    return (
        <div
            className="group relative flex cursor-grab flex-col gap-1.5 rounded-lg p-2 text-center active:cursor-grabbing transition select-none"
            style={{ border: '1px solid var(--editor-border)', background: 'var(--editor-surface-raised)' }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.borderColor = 'var(--editor-accent)'; (e.currentTarget as HTMLDivElement).style.background = 'var(--editor-surface-hover)'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.borderColor = 'var(--editor-border)'; (e.currentTarget as HTMLDivElement).style.background = 'var(--editor-surface-raised)'; }}
        >
            <div onMouseDown={onMouseDown} className="flex w-full flex-col gap-1.5">
                {media ? (
                    <span
                        className="block w-full [&_svg]:w-full [&_svg]:h-auto"
                        style={{ color: 'var(--editor-text-muted)' }}
                        dangerouslySetInnerHTML={{ __html: media }}
                    />
                ) : (
                    <span className="block text-center text-lg" style={{ color: 'var(--editor-text-faint)' }}>▦</span>
                )}
                <span className="text-[10px] leading-tight" style={{ color: 'var(--editor-text-secondary)' }}>{label}</span>
            </div>

            {/* Delete button — appears on hover */}
            <button
                onClick={(e) => { e.stopPropagation(); onDelete(); }}
                disabled={isDeleting}
                title={`Delete "${label}"`}
                className="absolute right-1 top-1 rounded p-0.5 opacity-0 transition group-hover:opacity-100 disabled:opacity-30"
                style={{ color: 'var(--editor-text-faint)' }}
                onMouseEnter={(e) => {
                    (e.currentTarget as HTMLButtonElement).style.background = 'rgb(239 68 68 / 0.1)';
                    (e.currentTarget as HTMLButtonElement).style.color = '#ef4444';
                }}
                onMouseLeave={(e) => {
                    (e.currentTarget as HTMLButtonElement).style.background = '';
                    (e.currentTarget as HTMLButtonElement).style.color = 'var(--editor-text-faint)';
                }}
            >
                {isDeleting ? <Loader2 size={10} className="animate-spin" /> : <Trash2 size={10} />}
            </button>
        </div>
    );
}
