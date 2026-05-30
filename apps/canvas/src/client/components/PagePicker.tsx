/**
 * @module client/components/PagePicker
 * Landing view — lists BC content pages for the selected channel and lets
 * the merchant open one in the Canvas editor or create a new blank page.
 * Uses --editor-* CSS variables for consistent light/dark theming.
 */
import { useEffect, useMemo, useState } from 'react';
import { Plus, FileText, Settings, CreditCard, Loader2, AlertCircle, ExternalLink, Search, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { OnboardingModal } from './OnboardingModal';
import { ThemeToggle } from './ThemeToggle';
import { useTheme } from '../lib/use-theme';

interface BCChannel {
    id: number;
    name: string;
    status: string;
}

interface BCPage {
    id: number;
    name: string;
    url: string;
    type: string;
    is_visible: boolean;
    channel_id: number;
    canvasProject?: CanvasPageMetadata | null;
}

interface CanvasPageMetadata {
    currentRevision: number;
    lastPublishedAt: string | null;
    productDataStaleAt: string | null;
    qualityScore: number | null;
    status: 'draft' | 'published' | 'conflict';
}

type VisibilityFilter = 'all' | 'visible' | 'hidden';
type PageSort = 'name-asc' | 'name-desc' | 'url-asc' | 'visible-first' | 'hidden-first';

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(path, init);
    if (!res.ok) {
        const body = await res.json().catch(() => ({ message: res.statusText })) as { message?: string };
        throw new Error(body.message ?? `HTTP ${res.status}`);
    }
    return res.json() as Promise<T>;
}

const inputCls = 'h-9 rounded-md px-3 text-xs outline-none transition';

export function PagePicker() {
    const { theme } = useTheme(); // subscribe so re-render happens on theme switch
    const [channels, setChannels] = useState<BCChannel[]>([]);
    const [selectedChannelId, setSelectedChannelId] = useState<number | null>(null);
    const [pages, setPages] = useState<BCPage[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [isCreating, setIsCreating] = useState(false);
    const [newPageName, setNewPageName] = useState('');
    const [showNewPage, setShowNewPage] = useState(false);
    const [showOnboarding, setShowOnboarding] = useState(false);
    const [storefrontUrl, setStorefrontUrl] = useState<string | null>(null);
    const [pageSearch, setPageSearch] = useState('');
    const [visibilityFilter, setVisibilityFilter] = useState<VisibilityFilter>('all');
    const [pageSort, setPageSort] = useState<PageSort>('name-asc');

    // suppress unused warning — theme forces re-render on switch
    void theme;

    const filteredPages = useMemo(() => {
        const query = pageSearch.trim().toLowerCase();
        const visibleRank = (page: BCPage) => page.is_visible ? 0 : 1;
        return pages.filter((page) => {
            const matchesSearch = !query || page.name.toLowerCase().includes(query) || page.url.toLowerCase().includes(query);
            const matchesVisibility = visibilityFilter === 'all'
                || (visibilityFilter === 'visible' && page.is_visible)
                || (visibilityFilter === 'hidden' && !page.is_visible);
            return matchesSearch && matchesVisibility;
        }).sort((a, b) => {
            if (pageSort === 'name-desc') return b.name.localeCompare(a.name);
            if (pageSort === 'url-asc') return a.url.localeCompare(b.url);
            if (pageSort === 'visible-first') return visibleRank(a) - visibleRank(b) || a.name.localeCompare(b.name);
            if (pageSort === 'hidden-first') return visibleRank(b) - visibleRank(a) || a.name.localeCompare(b.name);
            return a.name.localeCompare(b.name);
        });
    }, [pages, pageSearch, visibilityFilter, pageSort]);

    useEffect(() => {
        setError(null);
        Promise.all([
            apiFetch<BCChannel[]>('/api/channels'),
            apiFetch<{ brandColor: string | null; storefrontUrl: string | null }>('/api/settings'),
        ]).then(([ch, settings]) => {
            const active = ch.filter((c) => c.status === 'active' || c.status === 'prelaunch');
            setChannels(active);
            if (active.length > 0) setSelectedChannelId(active[0].id);
            if (!settings.brandColor) setShowOnboarding(true);
            if (settings.storefrontUrl) setStorefrontUrl(settings.storefrontUrl);
        }).catch((err) => setError((err as Error).message))
          .finally(() => setIsLoading(false));
    }, []);

    useEffect(() => {
        if (!selectedChannelId) return;
        setIsLoading(true);
        setError(null);
        apiFetch<BCPage[]>(`/api/pages?channelId=${selectedChannelId}`)
            .then((p) => setPages(p.filter((page) => page.type === 'page')))
            .catch((err) => setError((err as Error).message))
            .finally(() => setIsLoading(false));
    }, [selectedChannelId]);

    function openEditor(page: BCPage) {
        window.location.href = `/editor?pageId=${page.id}&channelId=${page.channel_id}`;
    }

    async function createPage() {
        if (!newPageName.trim() || !selectedChannelId) return;
        setIsCreating(true);
        try {
            const page = await apiFetch<BCPage>('/api/pages', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ name: newPageName.trim(), channelId: selectedChannelId }),
            });
            toast.success(`"${page.name}" created`);
            openEditor(page);
        } catch (err) {
            toast.error(`Failed to create page: ${(err as Error).message}`, { duration: Infinity });
        } finally {
            setIsCreating(false);
        }
    }

    return (
        <div
            className="flex h-screen flex-col"
            style={{ background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
        >
            {showOnboarding && <OnboardingModal onComplete={() => setShowOnboarding(false)} />}

            {/* Top nav */}
            <header
                className="flex items-center justify-between px-6 py-3"
                style={{ borderBottom: '1px solid var(--editor-border)', background: 'var(--editor-surface)' }}
            >
                <div>
                    <h1 className="text-base font-semibold tracking-tight" style={{ color: 'var(--editor-text)' }}>Canvas</h1>
                    <p className="text-xs" style={{ color: 'var(--editor-text-faint)' }}>Visual page editor for BigCommerce</p>
                </div>
                <nav className="flex items-center gap-2">
                    <ThemeToggle />
                    <NavButton href="/settings" icon={<Settings size={14} />} label="Settings" />
                    <NavButton href="/billing" icon={<CreditCard size={14} />} label="Plans" />
                </nav>
            </header>

            <main className="mx-auto w-full max-w-3xl flex-1 overflow-y-auto px-6 py-6">
                {/* Channel picker */}
                {channels.length > 1 && (
                    <div className="mb-4 flex items-center gap-2">
                        <span className="text-xs" style={{ color: 'var(--editor-text-muted)' }}>Channel:</span>
                        <select
                            value={selectedChannelId ?? ''}
                            onChange={(e) => setSelectedChannelId(Number(e.target.value))}
                            className={inputCls}
                            style={{ background: 'var(--editor-surface-raised)', border: '1px solid var(--editor-border)', color: 'var(--editor-text)' }}
                        >
                            {channels.map((ch) => <option key={ch.id} value={ch.id}>{ch.name}</option>)}
                        </select>
                    </div>
                )}

                {/* Header row */}
                <div className="mb-4 flex items-center justify-between gap-4">
                    <h2 className="text-sm font-semibold" style={{ color: 'var(--editor-text)' }}>Your pages</h2>
                    <button
                        onClick={() => setShowNewPage(true)}
                        className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-white transition"
                        style={{ background: 'var(--editor-accent)' }}
                        onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-accent-hover)'; }}
                        onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-accent)'; }}
                    >
                        <Plus size={13} />
                        New page
                    </button>
                </div>

                {/* Search + filters */}
                {pages.length > 0 && (
                    <div className="mb-4 flex flex-wrap items-center gap-2">
                        <label className="relative min-w-0 flex-1">
                            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--editor-text-faint)' }} />
                            <input
                                type="search"
                                value={pageSearch}
                                onChange={(e) => setPageSearch(e.target.value)}
                                placeholder="Search pages by name or URL"
                                className="h-9 w-full rounded-md pl-9 pr-3 text-xs outline-none transition"
                                style={{ background: 'var(--editor-surface)', border: '1px solid var(--editor-border)', color: 'var(--editor-text)' }}
                            />
                        </label>
                        <select
                            value={visibilityFilter}
                            onChange={(e) => setVisibilityFilter(e.target.value as VisibilityFilter)}
                            className={inputCls}
                            style={{ background: 'var(--editor-surface)', border: '1px solid var(--editor-border)', color: 'var(--editor-text)' }}
                        >
                            <option value="all">All visibility</option>
                            <option value="visible">Visible only</option>
                            <option value="hidden">Hidden only</option>
                        </select>
                        <select
                            value={pageSort}
                            onChange={(e) => setPageSort(e.target.value as PageSort)}
                            className={inputCls}
                            style={{ background: 'var(--editor-surface)', border: '1px solid var(--editor-border)', color: 'var(--editor-text)' }}
                        >
                            <option value="name-asc">Name A-Z</option>
                            <option value="name-desc">Name Z-A</option>
                            <option value="url-asc">URL A-Z</option>
                            <option value="visible-first">Visible first</option>
                            <option value="hidden-first">Hidden first</option>
                        </select>
                        {(pageSearch || visibilityFilter !== 'all') && (
                            <button
                                type="button"
                                onClick={() => { setPageSearch(''); setVisibilityFilter('all'); }}
                                className="h-9 rounded-md px-3 text-xs transition"
                                style={{ color: 'var(--editor-text-muted)' }}
                            >
                                Clear
                            </button>
                        )}
                    </div>
                )}

                {/* New page form */}
                {showNewPage && (
                    <div
                        className="mb-4 flex items-center gap-2 rounded-lg p-3"
                        style={{ border: '1px solid var(--editor-accent)', background: 'var(--editor-accent-subtle)' }}
                    >
                        <input
                            autoFocus
                            type="text"
                            value={newPageName}
                            onChange={(e) => setNewPageName(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && createPage()}
                            placeholder="Page name…"
                            className="flex-1 rounded-md px-3 py-1.5 text-xs outline-none transition"
                            style={{ background: 'var(--editor-surface)', border: '1px solid var(--editor-border)', color: 'var(--editor-text)' }}
                        />
                        <button
                            onClick={createPage}
                            disabled={isCreating || !newPageName.trim()}
                            className="rounded-md px-3 py-1.5 text-xs font-medium text-white transition disabled:opacity-50"
                            style={{ background: 'var(--editor-accent)' }}
                        >
                            {isCreating ? <Loader2 size={13} className="animate-spin" /> : 'Create'}
                        </button>
                        <button
                            onClick={() => { setShowNewPage(false); setNewPageName(''); }}
                            className="rounded-md px-3 py-1.5 text-xs transition"
                            style={{ border: '1px solid var(--editor-border)', color: 'var(--editor-text-muted)' }}
                        >
                            Cancel
                        </button>
                    </div>
                )}

                {/* Content states */}
                {isLoading ? (
                    <div className="flex items-center justify-center gap-2 py-8 text-sm" style={{ color: 'var(--editor-text-faint)' }}>
                        <Loader2 size={16} className="animate-spin" />
                        Loading pages…
                    </div>
                ) : error ? (
                    <div className="flex items-center gap-2 rounded-lg p-4 text-sm" style={{ border: '1px solid rgb(239 68 68 / 0.2)', background: 'rgb(239 68 68 / 0.06)', color: '#ef4444' }}>
                        <AlertCircle size={15} />
                        {error}
                    </div>
                ) : pages.length === 0 ? (
                    <EmptyPageList storefrontUrl={storefrontUrl} onCreateClick={() => setShowNewPage(true)} />
                ) : filteredPages.length === 0 ? (
                    <NoFilteredPages onClear={() => { setPageSearch(''); setVisibilityFilter('all'); }} />
                ) : (
                    <>
                        <p className="mb-2 text-xs" style={{ color: 'var(--editor-text-faint)' }}>
                            Showing {filteredPages.length} of {pages.length} content pages
                        </p>
                        <ul
                            className="overflow-hidden rounded-lg"
                            style={{ border: '1px solid var(--editor-border)' }}
                        >
                            {filteredPages.map((page) => (
                                <li key={page.id} style={{ borderBottom: '1px solid var(--editor-border)' }} className="last:border-b-0">
                                    <button
                                        onClick={() => openEditor(page)}
                                        className="group flex w-full items-center gap-3 px-4 py-3 text-left transition"
                                        style={{ background: 'var(--editor-surface)' }}
                                        onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-surface-raised)'; }}
                                        onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-surface)'; }}
                                    >
                                        <FileText size={15} className="shrink-0 transition" style={{ color: 'var(--editor-text-faint)' }} />
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-sm font-medium" style={{ color: 'var(--editor-text)' }}>{page.name}</p>
                                            <p className="truncate text-xs" style={{ color: 'var(--editor-text-faint)' }}>{page.url}</p>
                                        </div>
                                        <span
                                            className="rounded-full px-2 py-0.5 text-[10px]"
                                            style={page.is_visible
                                                ? { background: 'rgb(16 185 129 / 0.1)', color: '#059669' }
                                                : { background: 'var(--editor-surface-raised)', color: 'var(--editor-text-faint)' }
                                            }
                                        >
                                            {page.is_visible ? 'Visible' : 'Hidden'}
                                        </span>
                                        <CanvasProjectBadges metadata={page.canvasProject ?? null} />
                                        <span className="text-xs transition" style={{ color: 'var(--editor-text-faint)' }}>Edit →</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </>
                )}
            </main>
        </div>
    );
}

function EmptyPageList({ storefrontUrl, onCreateClick }: { storefrontUrl: string | null; onCreateClick: () => void }) {
    const adminPagesUrl = storefrontUrl
        ? `${storefrontUrl.replace(/\/$/, '')}/manage/content/pages`
        : null;

    return (
        <div
            className="rounded-xl border-2 border-dashed px-8 py-12 text-center"
            style={{ borderColor: 'var(--editor-border-strong)' }}
        >
            <div
                className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full"
                style={{ background: 'var(--editor-surface-raised)' }}
            >
                <FileText size={22} style={{ color: 'var(--editor-text-faint)' }} />
            </div>
            <h3 className="mb-1 text-sm font-semibold" style={{ color: 'var(--editor-text)' }}>No content pages yet</h3>
            <p className="mx-auto mb-6 max-w-xs text-xs" style={{ color: 'var(--editor-text-muted)' }}>
                This channel has no content pages. Create a new blank page here, or go to BigCommerce Admin to manage existing pages.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                    onClick={onCreateClick}
                    className="flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-medium text-white transition"
                    style={{ background: 'var(--editor-accent)' }}
                >
                    <Plus size={13} />
                    Create a page
                </button>
                {adminPagesUrl && (
                    <a
                        href={adminPagesUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 rounded-md px-4 py-2 text-xs transition"
                        style={{ border: '1px solid var(--editor-border)', color: 'var(--editor-text-muted)' }}
                    >
                        <ExternalLink size={12} />
                        View in BC Admin
                    </a>
                )}
            </div>
            <p className="mt-6 text-[11px]" style={{ color: 'var(--editor-text-faint)' }}>
                Only <span style={{ color: 'var(--editor-text-muted)' }}>Content Pages</span> (type: page) appear here.
            </p>
        </div>
    );
}

/** Maps canvas status to badge styles. Conflict is surfaced prominently so merchants notice it on the list. */
const STATUS_BADGE: Record<CanvasPageMetadata['status'], { style: React.CSSProperties; label: string; icon?: true }> = {
    published: { style: { background: 'rgb(16 185 129 / 0.1)', color: '#059669' }, label: 'Published' },
    draft:     { style: { background: 'var(--editor-surface-raised)', color: 'var(--editor-text-muted)' }, label: 'Draft' },
    conflict:  { style: { background: 'rgb(239 68 68 / 0.1)', color: '#ef4444' }, label: 'Conflict', icon: true },
};

function CanvasProjectBadges({ metadata }: { metadata: CanvasPageMetadata | null }) {
    if (!metadata) {
        return (
            <span className="rounded-full px-2 py-0.5 text-[10px]" style={{ background: 'var(--editor-surface-raised)', color: 'var(--editor-text-faint)' }}>
                Not edited
            </span>
        );
    }

    const scoreStyle = typeof metadata.qualityScore === 'number'
        ? metadata.qualityScore >= 90 ? { background: 'rgb(16 185 129 / 0.1)', color: '#059669' }
        : metadata.qualityScore >= 75 ? { background: 'var(--editor-accent-subtle)', color: 'var(--editor-accent)' }
        : { background: 'rgb(245 158 11 / 0.1)', color: '#d97706' }
        : null;

    const statusBadge = STATUS_BADGE[metadata.status] ?? STATUS_BADGE.draft;
    const publishedDate = metadata.lastPublishedAt
        ? new Date(metadata.lastPublishedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
        : null;

    return (
        <div className="flex shrink-0 flex-col items-end gap-1">
            <div className="flex items-center gap-1">
                {/* Status badge — conflict shown with warning icon for immediate visibility */}
                <span
                    className="flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-medium"
                    style={statusBadge.style}
                    title={`Page status: ${metadata.status}`}
                >
                    {statusBadge.icon && <AlertTriangle size={9} />}
                    {statusBadge.label}
                </span>
                <span
                    className="rounded-full px-2 py-0.5 text-[10px]"
                    style={{ background: 'var(--editor-accent-subtle)', color: 'var(--editor-accent)' }}
                    title={metadata.lastPublishedAt ? `Published ${new Date(metadata.lastPublishedAt).toLocaleString()}` : 'Published from Canvas'}
                >
                    Rev {metadata.currentRevision}
                </span>
                {scoreStyle && (
                    <span className="rounded-full px-2 py-0.5 text-[10px]" style={scoreStyle} title="Latest publish quality score">
                        {metadata.qualityScore}
                    </span>
                )}
                {metadata.productDataStaleAt && (
                    <span
                        className="rounded-full px-2 py-0.5 text-[10px]"
                        style={{ background: 'rgb(245 158 11 / 0.1)', color: '#d97706' }}
                        title={`Catalog data stale since ${new Date(metadata.productDataStaleAt).toLocaleString()}`}
                    >
                        Stale data
                    </span>
                )}
            </div>
            {/* Last published date shown inline so merchants can scan recency without hovering */}
            {publishedDate && (
                <time
                    className="text-[10px]"
                    style={{ color: 'var(--editor-text-faint)' }}
                    title={new Date(metadata.lastPublishedAt!).toLocaleString()}
                    dateTime={metadata.lastPublishedAt!}
                >
                    {publishedDate}
                </time>
            )}
        </div>
    );
}

function NoFilteredPages({ onClear }: { onClear: () => void }) {
    return (
        <div
            className="rounded-xl px-8 py-10 text-center"
            style={{ border: '1px solid var(--editor-border)', background: 'var(--editor-surface)' }}
        >
            <div
                className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full"
                style={{ background: 'var(--editor-surface-raised)' }}
            >
                <Search size={19} style={{ color: 'var(--editor-text-faint)' }} />
            </div>
            <h3 className="mb-1 text-sm font-semibold" style={{ color: 'var(--editor-text)' }}>No matching pages</h3>
            <p className="mx-auto mb-5 max-w-xs text-xs" style={{ color: 'var(--editor-text-muted)' }}>
                Adjust the search term or visibility filter to show more BigCommerce content pages.
            </p>
            <button
                type="button"
                onClick={onClear}
                className="rounded-md px-4 py-2 text-xs transition"
                style={{ border: '1px solid var(--editor-border)', color: 'var(--editor-text-muted)' }}
            >
                Clear filters
            </button>
        </div>
    );
}

function NavButton({ href, icon, label }: { href: string; icon: React.ReactNode; label: string }) {
    return (
        <a
            href={href}
            className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs transition"
            style={{ color: 'var(--editor-text-muted)' }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLAnchorElement).style.background = 'var(--editor-surface-raised)'; (e.currentTarget as HTMLAnchorElement).style.color = 'var(--editor-text)'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLAnchorElement).style.background = ''; (e.currentTarget as HTMLAnchorElement).style.color = 'var(--editor-text-muted)'; }}
        >
            {icon}
            {label}
        </a>
    );
}
