/**
 * @module client/components/editor/BlockPanel
 * Custom block sidebar for the Canvas editor.
 *
 * Renders categorized blocks from the GrapesJS block manager into a React panel.
 * Blocks are filtered by plan tier — BC product blocks require Growth+, custom HTML
 * requires Pro+. Locked blocks show an upgrade prompt instead of dragging.
 *
 * "My Blocks" (merchant-saved custom blocks) are intentionally excluded from this
 * panel — they live in the dedicated SavedBlocksPanel accessed via the rail icon.
 *
 * Styling uses --editor-* CSS variables from globals.css for consistent theming.
 */
import { useEffect, useState } from 'react';
import type { Editor as GrapesEditor, Block } from 'grapesjs';
import { Lock, LayoutTemplate, Plus, RefreshCcw, X } from 'lucide-react';

interface BlockPanelProps {
    editor: GrapesEditor | null;
    tier: string;
    /**
     * Incrementing version token — bumped by EditorPage when a new custom block
     * is saved so this panel re-fetches without needing a prop callback chain.
     */
    customBlockVersion?: number;
}

interface BlockCategory {
    label: string;
    blocks: Block[];
}

/** Maps GrapesJS block category labels to display order. */
const CATEGORY_ORDER = [
    'Templates',
    'Content',
    'Marketing',
    'Products',
    'Blog Posts',
    'Advanced',
];

/** Plan tier required for each block category. Absent = available on all tiers. */
const CATEGORY_TIER_GATE: Record<string, string | undefined> = {
    'Products':  'growth',
    'Advanced':  'pro',
};

const TIER_RANK: Record<string, number> = {
    free: 0, starter: 1, growth: 2, pro: 3, agency: 4,
};

function tierAllows(userTier: string, requiredTier: string): boolean {
    return (TIER_RANK[userTier] ?? 0) >= (TIER_RANK[requiredTier] ?? 0);
}

export function BlockPanel({ editor, tier, customBlockVersion: _customBlockVersion = 0 }: BlockPanelProps) {
    const [search, setSearch] = useState('');
    const [openCategories, setOpenCategories] = useState<Set<string>>(new Set(CATEGORY_ORDER));
    const [pendingTemplate, setPendingTemplate] = useState<Block | null>(null);

    // After the native block panel renders into #canvas-block-panel, tag each
    // .gjs-block element with the corresponding block ID so we can find it by ID
    // when forwarding mousedown events.
    useEffect(() => {
        if (!editor) return;
        function tagNativeBlocks() {
            const container = document.getElementById('canvas-block-panel');
            if (!container) return;
            const nativeEls = container.querySelectorAll<HTMLElement>('.gjs-block');
            const allBlocks = editor!.Blocks.getAll().models as Block[];
            nativeEls.forEach((el, i) => {
                const block = allBlocks[i];
                if (block) el.setAttribute('data-gjs-block-id', String(block.get('id')));
            });
        }
        // Tag after initial render and whenever blocks change.
        editor.on('block:add block:remove', tagNativeBlocks);
        // Small delay to let GrapesJS finish rendering postRender.
        const t = setTimeout(tagNativeBlocks, 100);
        return () => {
            clearTimeout(t);
            editor.off('block:add block:remove', tagNativeBlocks);
        };
    }, [editor]);

    if (!editor) {
        return (
            <div
                className="flex h-full items-center justify-center text-xs"
                style={{ color: 'var(--editor-text-faint)' }}
            >
                Loading blocks…
            </div>
        );
    }

    // Build categorized block list from GrapesJS block manager, excluding My Blocks.
    const allBlocks = editor.Blocks.getAll().models as Block[];
    const filtered = search.trim()
        ? allBlocks.filter((b) =>
              b.get('label')?.toLowerCase().includes(search.toLowerCase()),
          )
        : allBlocks;

    const byCategory: Record<string, Block[]> = {};
    for (const block of filtered) {
        const cat = (block.get('category') as { label?: string } | string | undefined);
        const catLabel = typeof cat === 'string' ? cat : (cat?.label ?? 'General');
        // My Blocks are shown in the dedicated SavedBlocksPanel, not here.
        if (catLabel === 'My Blocks') continue;
        byCategory[catLabel] = byCategory[catLabel] ?? [];
        byCategory[catLabel].push(block);
    }

    const categories: BlockCategory[] = [
        ...CATEGORY_ORDER.filter((c) => byCategory[c]).map((label) => ({
            label,
            blocks: byCategory[label],
        })),
        // Catch-all for any categories not in CATEGORY_ORDER.
        ...Object.entries(byCategory)
            .filter(([label]) => !CATEGORY_ORDER.includes(label))
            .map(([label, blocks]) => ({ label, blocks })),
    ];

    function toggleCategory(label: string) {
        setOpenCategories((prev) => {
            const next = new Set(prev);
            if (next.has(label)) next.delete(label); else next.add(label);
            return next;
        });
    }

    /**
     * Forwards the mousedown to the native hidden GrapesJS block element.
     *
     * GrapesJS renders its own .gjs-block elements into #canvas-block-panel (hidden).
     * Each native element has the full mousedown → sorter.startSort → mouseup →
     * sorter.endDrag lifecycle wired by GrapesJS. We dispatch a real MouseEvent on
     * the native element so GrapesJS handles all drag mechanics itself.
     */
    function startDrag(e: React.MouseEvent, block: Block) {
        if (e.button !== 0) return;
        const blockId = String(block.get('id') ?? '');
        if (!blockId) return;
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

    function isTemplateBlock(block: Block): boolean {
        const cat = block.get('category') as { label?: string } | string | undefined;
        const catLabel = typeof cat === 'string' ? cat : (cat?.label ?? '');
        return catLabel === 'Templates';
    }

    function getBlockContent(block: Block): Parameters<GrapesEditor['setComponents']>[0] {
        return block.get('content') as Parameters<GrapesEditor['setComponents']>[0];
    }

    function replacePageWithTemplate(block: Block) {
        editor!.setComponents(getBlockContent(block));
        editor!.select(editor!.getWrapper()?.components().at(0) ?? undefined);
        setPendingTemplate(null);
    }

    function insertTemplateSections(block: Block) {
        editor!.addComponents(getBlockContent(block));
        setPendingTemplate(null);
    }

    return (
        <div
            className="flex h-full flex-col"
            style={{ background: 'var(--editor-surface)' }}
        >
            {pendingTemplate && (
                <TemplateInsertModal
                    block={pendingTemplate}
                    onClose={() => setPendingTemplate(null)}
                    onReplace={() => replacePageWithTemplate(pendingTemplate)}
                    onInsert={() => insertTemplateSections(pendingTemplate)}
                />
            )}

            {/* Search */}
            <div
                className="px-3 py-2"
                style={{ borderBottom: '1px solid var(--editor-border)' }}
            >
                <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search blocks…"
                    className="w-full rounded-md px-3 py-1.5 text-xs outline-none transition"
                    style={{
                        background: 'var(--editor-surface-raised)',
                        border: '1px solid var(--editor-border)',
                        color: 'var(--editor-text)',
                    }}
                    onFocus={(e) => { e.currentTarget.style.borderColor = 'var(--editor-accent)'; }}
                    onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--editor-border)'; }}
                />
            </div>

            <div className="flex-1 overflow-y-auto">
                {categories.map(({ label, blocks }) => {
                    const requiredTier = CATEGORY_TIER_GATE[label];
                    const locked = requiredTier ? !tierAllows(tier, requiredTier) : false;
                    const isOpen = openCategories.has(label);

                    return (
                        <div key={label}>
                            <button
                                onClick={() => toggleCategory(label)}
                                className="flex w-full items-center justify-between px-3 py-2 text-left text-[10px] font-bold uppercase tracking-widest transition"
                                style={{
                                    color: 'var(--editor-text-muted)',
                                    borderBottom: '1px solid var(--editor-border)',
                                    background: 'var(--editor-surface-raised)',
                                }}
                            >
                                <span className="flex items-center gap-1.5">
                                    {locked && <Lock size={9} style={{ color: '#d97706' }} />}
                                    {label}
                                </span>
                                <span style={{ color: 'var(--editor-text-faint)' }}>{isOpen ? '−' : '+'}</span>
                            </button>

                            {isOpen && (
                                <div className="grid grid-cols-2 gap-1.5 p-2">
                                    {locked ? (
                                        <div
                                            className="col-span-2 rounded-lg p-3 text-center"
                                            style={{
                                                border: '1px solid rgb(245 158 11 / 0.25)',
                                                background: 'rgb(245 158 11 / 0.06)',
                                            }}
                                        >
                                            <Lock size={14} className="mx-auto mb-1" style={{ color: '#d97706' }} />
                                            <p className="text-xs" style={{ color: '#b45309' }}>
                                                Requires{' '}
                                                <span className="font-semibold capitalize">{requiredTier}</span>{' '}
                                                plan
                                            </p>
                                            <a
                                                href="/billing"
                                                onClick={() => sessionStorage.setItem('canvas_billing_returnTo', window.location.pathname + window.location.search)}
                                                className="mt-1.5 inline-block text-xs hover:underline"
                                                style={{ color: 'var(--editor-accent)' }}
                                            >
                                                Upgrade →
                                            </a>
                                        </div>
                                    ) : (
                                        blocks.map((block) => isTemplateBlock(block) ? (
                                            <TemplateBlockItem
                                                key={block.get('id')}
                                                block={block}
                                                onMouseDown={(e) => startDrag(e, block)}
                                                onClick={() => setPendingTemplate(block)}
                                            />
                                        ) : (
                                            <BlockItem
                                                key={block.get('id')}
                                                block={block}
                                                onMouseDown={(e) => startDrag(e, block)}
                                            />
                                        ))
                                    )}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

function TemplateInsertModal({
    block,
    onClose,
    onReplace,
    onInsert,
}: {
    block: Block;
    onClose: () => void;
    onReplace: () => void;
    onInsert: () => void;
}) {
    const label = block.get('label') ?? 'Template';

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ background: 'rgb(0 0 0 / 0.4)' }}>
            <div
                className="w-full max-w-sm rounded-xl shadow-2xl"
                style={{
                    background: 'var(--editor-surface)',
                    border: '1px solid var(--editor-border)',
                }}
            >
                <div
                    className="flex items-start gap-3 px-4 py-4"
                    style={{ borderBottom: '1px solid var(--editor-border)' }}
                >
                    <div
                        className="rounded-md p-2"
                        style={{ background: 'var(--editor-accent-subtle)', color: 'var(--editor-accent)' }}
                    >
                        <LayoutTemplate size={17} />
                    </div>
                    <div className="min-w-0 flex-1">
                        <h2 className="text-sm font-semibold" style={{ color: 'var(--editor-text)' }}>{label}</h2>
                        <p className="mt-1 text-xs leading-5" style={{ color: 'var(--editor-text-muted)' }}>
                            Choose how this full-page template should be added to the current page.
                        </p>
                    </div>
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
                <div className="grid gap-2 p-4">
                    <button
                        type="button"
                        onClick={onReplace}
                        className="flex items-start gap-3 rounded-lg px-3 py-3 text-left transition"
                        style={{ border: '1px solid var(--editor-border)', background: 'var(--editor-surface-raised)' }}
                        onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--editor-accent)'; }}
                        onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--editor-border)'; }}
                    >
                        <RefreshCcw size={15} className="mt-0.5 shrink-0" style={{ color: 'var(--editor-accent)' }} />
                        <span>
                            <span className="block text-xs font-medium" style={{ color: 'var(--editor-text)' }}>Replace page</span>
                            <span className="mt-0.5 block text-[10px] leading-4" style={{ color: 'var(--editor-text-muted)' }}>
                                Clear the canvas and start from this complete layout.
                            </span>
                        </span>
                    </button>
                    <button
                        type="button"
                        onClick={onInsert}
                        className="flex items-start gap-3 rounded-lg px-3 py-3 text-left transition"
                        style={{ border: '1px solid var(--editor-border)', background: 'var(--editor-surface-raised)' }}
                        onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--editor-accent)'; }}
                        onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--editor-border)'; }}
                    >
                        <Plus size={15} className="mt-0.5 shrink-0" style={{ color: 'var(--editor-accent)' }} />
                        <span>
                            <span className="block text-xs font-medium" style={{ color: 'var(--editor-text)' }}>Insert sections</span>
                            <span className="mt-0.5 block text-[10px] leading-4" style={{ color: 'var(--editor-text-muted)' }}>
                                Append the template sections below the current page.
                            </span>
                        </span>
                    </button>
                </div>
            </div>
        </div>
    );
}

function TemplateBlockItem({
    block,
    onMouseDown,
    onClick,
}: {
    block: Block;
    onMouseDown: (e: React.MouseEvent) => void;
    onClick: () => void;
}) {
    const label = block.get('label') ?? 'Template';
    const media = block.get('media') as string | undefined;

    return (
        <button
            type="button"
            onMouseDown={onMouseDown}
            onClick={onClick}
            className="col-span-2 flex cursor-grab items-center gap-3 rounded-lg p-2 text-left transition select-none active:cursor-grabbing"
            style={{ border: '1px solid var(--editor-border)', background: 'var(--editor-surface-raised)' }}
            title={`Drag to add ${label}`}
            onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--editor-accent)'; (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-surface-hover)'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--editor-border)'; (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-surface-raised)'; }}
        >
            <span
                className="flex h-10 w-14 shrink-0 items-center justify-center rounded [&_svg]:h-auto [&_svg]:w-full"
                style={{ background: 'var(--editor-bg)', color: 'var(--editor-text-faint)' }}
            >
                {media ? <span dangerouslySetInnerHTML={{ __html: media }} /> : <LayoutTemplate size={16} />}
            </span>
            <span className="min-w-0">
                <span className="block truncate text-xs font-medium" style={{ color: 'var(--editor-text)' }}>{label}</span>
                <span className="mt-0.5 block text-[10px]" style={{ color: 'var(--editor-text-faint)' }}>Replace page or insert sections</span>
            </span>
        </button>
    );
}

export function BlockItem({ block, onMouseDown }: {
    block: Block;
    onMouseDown: (e: React.MouseEvent) => void;
}) {
    const label = block.get('label') ?? 'Block';
    const media = block.get('media') as string | undefined;

    return (
        <div
            onMouseDown={onMouseDown}
            className="flex cursor-grab flex-col gap-1.5 rounded-lg p-2 text-center active:cursor-grabbing transition select-none"
            style={{ border: '1px solid var(--editor-border)', background: 'var(--editor-surface-raised)' }}
            title={`Drag to add ${label}`}
            onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.borderColor = 'var(--editor-accent)'; (e.currentTarget as HTMLDivElement).style.background = 'var(--editor-surface-hover)'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.borderColor = 'var(--editor-border)'; (e.currentTarget as HTMLDivElement).style.background = 'var(--editor-surface-raised)'; }}
        >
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
    );
}

/** Re-export for use in SavedBlocksPanel and other consumers. */
export type { BlockPanelProps };
