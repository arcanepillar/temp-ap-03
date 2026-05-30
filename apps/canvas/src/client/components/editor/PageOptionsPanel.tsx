/**
 * @module client/components/editor/PageOptionsPanel
 * Panel for editing BigCommerce page metadata without re-publishing content.
 *
 * Editable fields:
 *   - Title (page name in BC nav + browser tab)
 *   - URL slug
 *   - Visibility (shown in storefront navigation)
 *   - Page type (page = theme-styled, raw = no theme wrapper)
 *   - Meta title (SEO)
 *   - Meta description (SEO)
 *   - Search keywords
 *
 * Writes to PATCH /api/pages/:pageId — does NOT touch the Canvas marker or
 * page body, so the save/publish flow is unaffected. Changes take effect on
 * the BC storefront immediately after saving.
 */
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { FileText, Loader2, Save } from 'lucide-react';

interface PageOptionsProps {
    pageId: number;
    channelId: number;
    /** Initial values loaded when the panel first opens — refreshed on save. */
    initialName: string;
    initialUrl: string;
    /** Called when name changes so the Toolbar title stays in sync. */
    onNameChange: (name: string) => void;
}

interface PageMeta {
    name: string;
    url: string;
    is_visible: boolean;
    type: 'page' | 'raw';
    meta_title: string;
    meta_description: string;
    search_keywords: string;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(path, init);
    if (!res.ok) {
        const body = await res.json().catch(() => ({ message: res.statusText })) as { message?: string };
        throw new Error(body.message ?? `HTTP ${res.status}`);
    }
    return res.json() as Promise<T>;
}

export function PageOptionsPanel({
    pageId,
    channelId,
    initialName,
    initialUrl,
    onNameChange,
}: PageOptionsProps) {
    const [form, setForm] = useState<PageMeta>({
        name: initialName,
        url: initialUrl,
        is_visible: true,
        type: 'page',
        meta_title: '',
        meta_description: '',
        search_keywords: '',
    });
    const [isSaving, setIsSaving] = useState(false);
    const [isLoading, setIsLoading] = useState(true);

    // Load full page meta on mount — the parent only passes name and url.
    useEffect(() => {
        setIsLoading(true);
        apiFetch<PageMeta>(`/api/pages/${pageId}?channelId=${channelId}`)
            .then((data) => {
                setForm({
                    name: data.name ?? initialName,
                    url: data.url ?? initialUrl,
                    is_visible: data.is_visible ?? true,
                    type: (data.type === 'raw' ? 'raw' : 'page'),
                    meta_title: data.meta_title ?? '',
                    meta_description: data.meta_description ?? '',
                    search_keywords: data.search_keywords ?? '',
                });
            })
            .catch(() => {
                // Fall back to parent-supplied values — non-critical.
            })
            .finally(() => setIsLoading(false));
    // pageId and channelId are stable for the editor session — load once on mount.
    }, [pageId, channelId]);

    async function handleSave() {
        setIsSaving(true);
        try {
            await apiFetch(`/api/pages/${pageId}`, {
                method: 'PATCH',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    channelId,
                    name: form.name.trim(),
                    url: form.url.trim() || undefined,
                    is_visible: form.is_visible,
                    type: form.type,
                    meta_title: form.meta_title.trim() || undefined,
                    meta_description: form.meta_description.trim() || undefined,
                    search_keywords: form.search_keywords.trim() || undefined,
                }),
            });
            toast.success('Page settings saved');
            onNameChange(form.name.trim());
        } catch (err) {
            toast.error(`Failed to save page settings: ${(err as Error).message}`, { duration: Infinity });
        } finally {
            setIsSaving(false);
        }
    }

    function set<K extends keyof PageMeta>(key: K, value: PageMeta[K]) {
        setForm((prev) => ({ ...prev, [key]: value }));
    }

    return (
        <div className="flex h-full flex-col" style={{ background: 'var(--editor-surface)' }}>
            {/* Header */}
            <div
                className="flex items-center gap-2 px-3 py-2.5"
                style={{ borderBottom: '1px solid var(--editor-border)', background: 'var(--editor-surface-raised)' }}
            >
                <FileText size={13} style={{ color: 'var(--editor-accent)' }} />
                <p className="flex-1 text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--editor-text-muted)' }}>
                    Page Settings
                </p>
            </div>

            {isLoading ? (
                <div className="flex flex-1 items-center justify-center">
                    <Loader2 size={18} className="animate-spin" style={{ color: 'var(--editor-text-faint)' }} />
                </div>
            ) : (
                <div className="flex-1 overflow-y-auto">
                    <Section title="Page Info">
                        <Field label="Title">
                            <Input
                                value={form.name}
                                onChange={(v) => set('name', v)}
                                placeholder="Page title"
                            />
                        </Field>
                        <Field label="URL slug">
                            <Input
                                value={form.url}
                                onChange={(v) => set('url', v)}
                                placeholder="/my-page"
                            />
                            <p className="mt-1 text-[10px]" style={{ color: 'var(--editor-text-faint)' }}>
                                Leave blank to keep the current URL.
                            </p>
                        </Field>
                    </Section>

                    <Section title="Visibility">
                        <Toggle
                            label="Show in storefront"
                            description="When off, the page is only accessible by direct URL."
                            checked={form.is_visible}
                            onChange={(v) => set('is_visible', v)}
                        />
                        <Toggle
                            label="Raw page (no theme)"
                            description="Serves the page without the storefront theme wrapper. Useful for fully custom layouts."
                            checked={form.type === 'raw'}
                            onChange={(v) => set('type', v ? 'raw' : 'page')}
                        />
                    </Section>

                    <Section title="SEO">
                        <Field label="Meta title">
                            <Input
                                value={form.meta_title}
                                onChange={(v) => set('meta_title', v)}
                                placeholder="Overrides page title in search results"
                            />
                        </Field>
                        <Field label="Meta description">
                            <Textarea
                                value={form.meta_description}
                                onChange={(v) => set('meta_description', v)}
                                placeholder="Short summary shown in search engine results (150–160 chars)"
                                rows={3}
                            />
                        </Field>
                        <Field label="Search keywords">
                            <Input
                                value={form.search_keywords}
                                onChange={(v) => set('search_keywords', v)}
                                placeholder="comma, separated, keywords"
                            />
                        </Field>
                    </Section>
                </div>
            )}

            {/* Save button */}
            <div
                className="shrink-0 px-3 py-3"
                style={{ borderTop: '1px solid var(--editor-border)' }}
            >
                <button
                    onClick={handleSave}
                    disabled={isSaving || isLoading}
                    className="flex w-full items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-50"
                    style={{ background: 'var(--editor-accent)' }}
                    onMouseEnter={(e) => { if (!isSaving) (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-accent-hover)'; }}
                    onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-accent)'; }}
                >
                    {isSaving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                    {isSaving ? 'Saving…' : 'Save settings'}
                </button>
            </div>
        </div>
    );
}

// ── Internal sub-components ───────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <div style={{ borderBottom: '1px solid var(--editor-border)' }}>
            <p
                className="px-3 pt-3 pb-1 text-[9px] font-bold uppercase tracking-widest"
                style={{ color: 'var(--editor-text-faint)' }}
            >
                {title}
            </p>
            <div className="px-3 pb-3 flex flex-col gap-3">
                {children}
            </div>
        </div>
    );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div>
            <label className="mb-1 block text-[10px] font-medium" style={{ color: 'var(--editor-text-muted)' }}>
                {label}
            </label>
            {children}
        </div>
    );
}

function Input({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
    return (
        <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className="w-full rounded-md px-2.5 py-1.5 text-xs outline-none transition"
            style={{
                background: 'var(--editor-surface-raised)',
                border: '1px solid var(--editor-border)',
                color: 'var(--editor-text)',
            }}
            onFocus={(e) => { e.currentTarget.style.borderColor = 'var(--editor-accent)'; e.currentTarget.style.boxShadow = '0 0 0 1px var(--editor-accent-subtle)'; }}
            onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--editor-border)'; e.currentTarget.style.boxShadow = ''; }}
        />
    );
}

function Textarea({ value, onChange, placeholder, rows = 3 }: { value: string; onChange: (v: string) => void; placeholder?: string; rows?: number }) {
    return (
        <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            rows={rows}
            className="w-full resize-none rounded-md px-2.5 py-1.5 text-xs outline-none transition"
            style={{
                background: 'var(--editor-surface-raised)',
                border: '1px solid var(--editor-border)',
                color: 'var(--editor-text)',
            }}
            onFocus={(e) => { e.currentTarget.style.borderColor = 'var(--editor-accent)'; e.currentTarget.style.boxShadow = '0 0 0 1px var(--editor-accent-subtle)'; }}
            onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--editor-border)'; e.currentTarget.style.boxShadow = ''; }}
        />
    );
}

function Toggle({ label, description, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void; description?: string }) {
    return (
        <div className="flex items-start gap-3">
            <button
                type="button"
                role="switch"
                aria-checked={checked}
                onClick={() => onChange(!checked)}
                className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors"
                style={{ background: checked ? 'var(--editor-accent)' : 'var(--editor-border-strong)' }}
            >
                <span
                    className="absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform"
                    style={{ transform: checked ? 'translateX(16px)' : 'translateX(0)' }}
                />
            </button>
            <div className="min-w-0">
                <p className="text-xs font-medium" style={{ color: 'var(--editor-text)' }}>{label}</p>
                {description && (
                    <p className="mt-0.5 text-[10px] leading-4" style={{ color: 'var(--editor-text-faint)' }}>{description}</p>
                )}
            </div>
        </div>
    );
}
