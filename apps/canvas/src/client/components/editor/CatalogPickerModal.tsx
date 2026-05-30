/**
 * @module client/components/editor/CatalogPickerModal
 * Searchable BigCommerce catalog picker used by BC product block traits.
 * Uses --editor-* CSS variables for consistent light/dark theming.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Search, X } from 'lucide-react';
import { toast } from 'sonner';

export type CatalogPickerKind = 'brand' | 'category' | 'product' | 'blog-post';

interface CatalogEntity {
    id: number;
    name: string;
    title?: string; // blog posts use title instead of name
}

interface CatalogPickerModalProps {
    kind: CatalogPickerKind;
    multiple?: boolean;
    selectedIds: number[];
    onApply: (ids: number[]) => void;
    onClose: () => void;
}

async function apiFetch<T>(path: string): Promise<T> {
    const res = await fetch(path);
    if (!res.ok) {
        const body = await res.json().catch(() => ({ message: res.statusText })) as { message?: string };
        throw new Error(body.message ?? `HTTP ${res.status}`);
    }
    return res.json() as Promise<T>;
}

function titleForKind(kind: CatalogPickerKind, multiple: boolean): string {
    const nouns: Record<CatalogPickerKind, string> = {
        product: 'product', category: 'category', brand: 'brand', 'blog-post': 'blog post',
    };
    const noun = nouns[kind];
    return `${multiple ? 'Choose' : 'Choose a'} ${noun}${multiple ? 's' : ''}`;
}

function endpointForKind(kind: CatalogPickerKind, query: string): string {
    if (kind === 'product') {
        const params = new URLSearchParams();
        if (query.trim()) params.set('keyword', query.trim());
        return `/api/catalog/products${params.size ? `?${params}` : ''}`;
    }
    if (kind === 'category') return '/api/catalog/categories';
    if (kind === 'blog-post') return '/api/catalog/blog-posts';
    return '/api/catalog/brands';
}

function entityName(entity: CatalogEntity): string {
    return entity.name || entity.title || `ID ${entity.id}`;
}

export function CatalogPickerModal({ kind, multiple = false, selectedIds, onApply, onClose }: CatalogPickerModalProps) {
    const [query, setQuery] = useState('');
    const [items, setItems] = useState<CatalogEntity[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [draftIds, setDraftIds] = useState<Set<number>>(new Set(selectedIds));

    const loadItems = useCallback((search: string) => {
        setIsLoading(true);
        apiFetch<CatalogEntity[]>(endpointForKind(kind, search))
            .then(setItems)
            .catch((err) => toast.error(`Failed to load ${kind}s: ${(err as Error).message}`, { duration: Infinity }))
            .finally(() => setIsLoading(false));
    }, [kind]);

    useEffect(() => {
        if (kind === 'product') {
            const timer = setTimeout(() => loadItems(query), 300);
            return () => clearTimeout(timer);
        }
        loadItems('');
        return undefined;
    }, [kind, loadItems, query]);

    const visibleItems = useMemo(() => {
        if (kind === 'product' || !query.trim()) return items;
        const q = query.trim().toLowerCase();
        return items.filter((item) => entityName(item).toLowerCase().includes(q));
    }, [items, kind, query]);

    function toggle(id: number) {
        setDraftIds((prev) => {
            if (!multiple) return new Set([id]);
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-sm" style={{ background: 'rgb(0 0 0 / 0.6)' }}>
            <div
                className="flex h-[70vh] w-130 max-w-[95vw] flex-col rounded-xl shadow-2xl"
                style={{ background: 'var(--editor-surface)', border: '1px solid var(--editor-border)' }}
            >
                {/* Header */}
                <div
                    className="flex items-center justify-between px-4 py-3"
                    style={{ borderBottom: '1px solid var(--editor-border)' }}
                >
                    <h2 className="text-sm font-semibold" style={{ color: 'var(--editor-text)' }}>
                        {titleForKind(kind, multiple)}
                    </h2>
                    <button
                        onClick={onClose}
                        className="rounded-md p-1.5 transition"
                        style={{ color: 'var(--editor-text-muted)' }}
                        aria-label="Close picker"
                    >
                        <X size={16} />
                    </button>
                </div>

                {/* Search */}
                <div className="p-3" style={{ borderBottom: '1px solid var(--editor-border)' }}>
                    <label
                        className="flex items-center gap-2 rounded-md px-2 py-1.5"
                        style={{ background: 'var(--editor-surface-raised)', border: '1px solid var(--editor-border)' }}
                    >
                        <Search size={14} style={{ color: 'var(--editor-text-faint)' }} />
                        <input
                            type="search"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder={`Search ${kind}s…`}
                            className="min-w-0 flex-1 bg-transparent text-xs outline-none"
                            style={{ color: 'var(--editor-text)' }}
                            autoFocus
                        />
                    </label>
                </div>

                {/* Results */}
                <div className="min-h-0 flex-1 overflow-y-auto p-2">
                    {isLoading ? (
                        <div className="flex h-full items-center justify-center">
                            <Loader2 size={20} className="animate-spin" style={{ color: 'var(--editor-text-faint)' }} />
                        </div>
                    ) : visibleItems.length === 0 ? (
                        <div className="flex h-full items-center justify-center text-xs" style={{ color: 'var(--editor-text-faint)' }}>
                            No {kind}s found.
                        </div>
                    ) : (
                        <div className="flex flex-col gap-0.5">
                            {visibleItems.map((item) => {
                                const isSelected = draftIds.has(item.id);
                                return (
                                    <button
                                        key={item.id}
                                        onClick={() => toggle(item.id)}
                                        className="flex items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition"
                                        style={{
                                            background: isSelected ? 'var(--editor-surface-active)' : 'transparent',
                                            color: 'var(--editor-text)',
                                        }}
                                        onMouseEnter={(e) => { if (!isSelected) (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-surface-raised)'; }}
                                        onMouseLeave={(e) => { if (!isSelected) (e.currentTarget as HTMLButtonElement).style.background = 'transparent'; }}
                                    >
                                        <span className="min-w-0">
                                            <span className="block truncate font-medium">{entityName(item)}</span>
                                            <span className="text-[10px]" style={{ color: 'var(--editor-text-faint)' }}>ID {item.id}</span>
                                        </span>
                                        <span
                                            className="flex h-5 w-5 shrink-0 items-center justify-center rounded"
                                            style={isSelected
                                                ? { background: 'var(--editor-accent)', color: '#fff' }
                                                : { border: '1px solid var(--editor-border)', color: 'transparent' }
                                            }
                                        >
                                            <Check size={12} />
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div
                    className="flex items-center justify-between px-4 py-3"
                    style={{ borderTop: '1px solid var(--editor-border)' }}
                >
                    <p className="text-[11px]" style={{ color: 'var(--editor-text-faint)' }}>
                        {draftIds.size} selected
                    </p>
                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => setDraftIds(new Set())}
                            className="rounded-md px-3 py-1.5 text-xs transition"
                            style={{ color: 'var(--editor-text-muted)' }}
                        >
                            Clear
                        </button>
                        <button
                            onClick={() => onApply([...draftIds])}
                            className="rounded-md px-3 py-1.5 text-xs font-medium text-white transition"
                            style={{ background: 'var(--editor-accent)' }}
                        >
                            Apply
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
