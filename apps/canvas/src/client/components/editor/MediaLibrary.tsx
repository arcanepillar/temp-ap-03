/**
 * @module client/components/editor/MediaLibrary
 * In-editor media browser for Canvas.
 *
 * Shown as a modal when the merchant clicks "Insert image" in the editor or
 * opens the asset manager via GrapesJS. Supports:
 *   - Browsing existing media (R2 public CDN URLs)
 *   - Direct upload via presigned PUT URL (no bytes through Railway)
 *   - Delete with ownership verification (server checks store prefix)
 *   - Plan-gated uploads (Free tier cannot upload)
 *
 * Integration:
 *   The GrapesJS asset manager is replaced by this component. EditorPage
 *   listens to the GrapesJS `asset:open` event and shows this modal instead
 *   of the built-in asset manager UI.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Copy, Search, Upload, Trash2, X, Loader2, ImageIcon } from 'lucide-react';

interface MediaItem {
    key: string;
    url: string;
    size: number;
    lastModified: string;
    filename: string;
}

interface MediaLibraryProps {
    /** Called when merchant selects an image — inserts the URL into the editor. */
    onSelect: (url: string) => void;
    onClose: () => void;
    /** Whether the current plan allows uploads. */
    canUpload: boolean;
    /**
     * When true, renders as an inline panel (no fixed overlay) for use inside
     * the EditorDrawer sidebar. When false (default), renders as a modal overlay.
     */
    inline?: boolean;
}

type MediaSort = 'newest' | 'oldest' | 'name' | 'largest';

const LARGE_MEDIA_WARNING_BYTES = 1_048_576;

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(path, init);
    if (!res.ok) {
        const body = await res.json().catch(() => ({ message: res.statusText })) as { message?: string };
        throw new Error(body.message ?? `HTTP ${res.status}`);
    }
    return res.json() as Promise<T>;
}

function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes}B`;
    if (bytes < 1_048_576) return `${(bytes / 1024).toFixed(1)}KB`;
    return `${(bytes / 1_048_576).toFixed(1)}MB`;
}

function formatDate(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function MediaLibrary({ onSelect, onClose, canUpload, inline = false }: MediaLibraryProps) {
    const [items, setItems] = useState<MediaItem[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isUploading, setIsUploading] = useState(false);
    const [deletingKey, setDeletingKey] = useState<string | null>(null);
    const [search, setSearch] = useState('');
    const [sort, setSort] = useState<MediaSort>('newest');
    const fileInputRef = useRef<HTMLInputElement>(null);

    const visibleItems = useMemo(() => {
        const query = search.trim().toLowerCase();
        return items.filter((item) => {
            if (!query) return true;
            return item.filename.toLowerCase().includes(query);
        }).sort((a, b) => {
            if (sort === 'oldest') return new Date(a.lastModified).getTime() - new Date(b.lastModified).getTime();
            if (sort === 'name') return a.filename.localeCompare(b.filename);
            if (sort === 'largest') return b.size - a.size;
            return new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime();
        });
    }, [items, search, sort]);

    const loadMedia = useCallback(() => {
        setIsLoading(true);
        apiFetch<MediaItem[]>('/api/media')
            .then(setItems)
            .catch((err) => toast.error(`Failed to load media: ${(err as Error).message}`))
            .finally(() => setIsLoading(false));
    }, []);

    useEffect(() => { loadMedia(); }, [loadMedia]);

    async function handleUpload(files: FileList | null) {
        if (!files || files.length === 0 || !canUpload) return;

        setIsUploading(true);
        try {
            for (const file of Array.from(files)) {
                if (file.size > LARGE_MEDIA_WARNING_BYTES) {
                    toast.warning(`${file.name} is ${formatBytes(file.size)}. Large images can slow storefront pages.`);
                }
                // Get presigned upload URL from server.
                const { uploadUrl, cdnUrl } = await apiFetch<{ uploadUrl: string; cdnUrl: string }>(
                    '/api/media/upload-url',
                    {
                        method: 'POST',
                        headers: { 'content-type': 'application/json' },
                        body: JSON.stringify({
                            filename: file.name,
                            contentType: file.type,
                            size: file.size,
                        }),
                    },
                );

                // Upload directly to R2 — no bytes through Railway.
                const uploadRes = await fetch(uploadUrl, {
                    method: 'PUT',
                    headers: { 'content-type': file.type },
                    body: file,
                });

                if (!uploadRes.ok) throw new Error(`Upload failed: ${uploadRes.statusText}`);

                toast.success(`${file.name} uploaded`);
                // Optimistically add to list using the CDN URL.
                setItems((prev) => [
                    {
                        key: cdnUrl,
                        url: cdnUrl,
                        size: file.size,
                        lastModified: new Date().toISOString(),
                        filename: file.name,
                    },
                    ...prev,
                ]);
            }
        } catch (err) {
            toast.error((err as Error).message);
        } finally {
            setIsUploading(false);
            // Reload to get accurate keys from server.
            loadMedia();
        }
    }

    async function handleDelete(item: MediaItem) {
        setDeletingKey(item.key);
        try {
            const res = await fetch(`/api/media?key=${encodeURIComponent(item.key)}`, { method: 'DELETE' });
            if (!res.ok) {
                const body = await res.json().catch(() => ({ message: res.statusText })) as { message?: string };
                throw new Error(body.message ?? `HTTP ${res.status}`);
            }
            setItems((prev) => prev.filter((i) => i.key !== item.key));
            toast.success('File deleted');
        } catch (err) {
            toast.error(`Delete failed: ${(err as Error).message}`);
        } finally {
            setDeletingKey(null);
        }
    }

    const inner = (
        <div className={inline ? 'flex h-full flex-col' : 'flex h-[75vh] w-200 max-w-[95vw] flex-col rounded-2xl border border-zinc-700 bg-zinc-900 shadow-2xl'}>
                {/* Header */}
                <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3">
                    <h2 className="text-sm font-semibold">Media Library</h2>
                    <div className="flex items-center gap-2">
                        {canUpload ? (
                            <>
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept="image/jpeg,image/png,image/gif,image/webp,image/avif"
                                    multiple
                                    className="hidden"
                                    onChange={(e) => handleUpload(e.target.files)}
                                />
                                <button
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={isUploading}
                                    className="flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50 transition"
                                >
                                    {isUploading
                                        ? <Loader2 size={13} className="animate-spin" />
                                        : <Upload size={13} />}
                                    Upload
                                </button>
                            </>
                        ) : (
                            <span className="text-xs text-amber-400">
                                Upgrade to Starter to upload media
                            </span>
                        )}
                        <button
                            onClick={onClose}
                            className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white transition"
                        >
                            <X size={16} />
                        </button>
                    </div>
                </div>

                {/* Grid */}
                <div className="border-b border-zinc-800 px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <label className="relative min-w-0 flex-1">
                            <Search
                                size={14}
                                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
                            />
                            <input
                                type="search"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                placeholder="Search media by filename"
                                className="h-9 w-full rounded-md border border-zinc-800 bg-zinc-950 pl-9 pr-3 text-xs text-zinc-200 outline-none transition placeholder:text-zinc-600 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                            />
                        </label>
                        <select
                            value={sort}
                            onChange={(event) => setSort(event.target.value as MediaSort)}
                            className="h-9 rounded-md border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-300 outline-none transition focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                        >
                            <option value="newest">Newest first</option>
                            <option value="oldest">Oldest first</option>
                            <option value="name">Name A-Z</option>
                            <option value="largest">Largest first</option>
                        </select>
                        {(search || sort !== 'newest') && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSearch('');
                                    setSort('newest');
                                }}
                                className="h-9 rounded-md px-3 text-xs text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-200"
                            >
                                Clear
                            </button>
                        )}
                    </div>
                    <p className="mt-2 text-[10px] text-zinc-600">
                        {items.length === 0
                            ? 'Upload store-owned media to reuse across Canvas pages.'
                            : `Showing ${visibleItems.length} of ${items.length} files. Add descriptive alt text after inserting images.`}
                    </p>
                </div>

                <div className="flex-1 overflow-y-auto p-4">
                    {isLoading ? (
                        <div className="flex h-full items-center justify-center">
                            <Loader2 size={20} className="animate-spin text-zinc-500" />
                        </div>
                    ) : items.length === 0 ? (
                        <div className="flex h-full flex-col items-center justify-center gap-3 text-zinc-500">
                            <ImageIcon size={32} className="text-zinc-700" />
                            <p className="text-sm">No media uploaded yet.</p>
                            {canUpload && (
                                <button
                                    onClick={() => fileInputRef.current?.click()}
                                    className="text-xs text-indigo-400 hover:underline"
                                >
                                    Upload your first image →
                                </button>
                            )}
                        </div>
                    ) : visibleItems.length === 0 ? (
                        <div className="flex h-full flex-col items-center justify-center gap-3 text-zinc-500">
                            <Search size={28} className="text-zinc-700" />
                            <p className="text-sm">No media matches your filters.</p>
                            <button
                                type="button"
                                onClick={() => {
                                    setSearch('');
                                    setSort('newest');
                                }}
                                className="text-xs text-indigo-400 hover:underline"
                            >
                                Clear filters
                            </button>
                        </div>
                    ) : (
                        // Drop zone + grid
                        <div
                            className="grid grid-cols-4 gap-3"
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => {
                                e.preventDefault();
                                handleUpload(e.dataTransfer.files);
                            }}
                        >
                            {visibleItems.map((item) => (
                                <MediaCard
                                    key={item.key}
                                    item={item}
                                    isDeleting={deletingKey === item.key}
                                    onSelect={() => onSelect(item.url)}
                                    onDelete={() => handleDelete(item)}
                                />
                            ))}
                        </div>
                    )}
                </div>
            </div>
    );

    if (inline) return inner;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
            {inner}
        </div>
    );
}

function MediaCard({
    item,
    isDeleting,
    onSelect,
    onDelete,
}: {
    item: MediaItem;
    isDeleting: boolean;
    onSelect: () => void;
    onDelete: () => void;
}) {
    const [dimensions, setDimensions] = useState('');
    const isLarge = item.size > LARGE_MEDIA_WARNING_BYTES;

    async function copyUrl() {
        try {
            await navigator.clipboard.writeText(item.url);
            toast.success('Media URL copied');
        } catch {
            toast.error('Could not copy media URL');
        }
    }

    return (
        <div className="group relative overflow-hidden rounded-lg border border-zinc-700 bg-zinc-800">
            <button
                onClick={onSelect}
                className="block w-full"
                title={`Insert ${item.filename}`}
            >
                <img
                    src={item.url}
                    alt={item.filename}
                    className="h-28 w-full object-cover transition group-hover:opacity-80"
                    loading="lazy"
                    onLoad={(event) => {
                        const image = event.currentTarget;
                        setDimensions(`${image.naturalWidth}×${image.naturalHeight}`);
                    }}
                />
            </button>
            <div className="px-2 py-1.5">
                <div className="flex items-center gap-1">
                    <p className="min-w-0 flex-1 truncate text-[10px] text-zinc-400" title={item.filename}>
                        {item.filename}
                    </p>
                    {isLarge && (
                        <AlertTriangle
                            size={10}
                            className="shrink-0 text-amber-400"
                            aria-label="Large file"
                        />
                    )}
                </div>
                <p className="mt-0.5 truncate text-[10px] text-zinc-600">
                    {formatBytes(item.size)}
                    {dimensions ? ` · ${dimensions}` : ''}
                    {item.lastModified ? ` · ${formatDate(item.lastModified)}` : ''}
                </p>
            </div>
            <div className="absolute right-1.5 top-1.5 flex gap-1 opacity-0 transition group-hover:opacity-100">
                <button
                    onClick={copyUrl}
                    className="rounded-md bg-black/60 p-1 text-zinc-300 transition hover:bg-zinc-900 hover:text-white"
                    title="Copy URL"
                >
                    <Copy size={11} />
                </button>
                <button
                    onClick={onDelete}
                    disabled={isDeleting}
                    className="rounded-md bg-black/60 p-1 text-zinc-300 transition hover:bg-red-900/80 hover:text-red-300 disabled:opacity-50"
                    title="Delete"
                >
                    {isDeleting ? <Loader2 size={11} className="animate-spin" /> : <Trash2 size={11} />}
                </button>
            </div>
        </div>
    );
}
