/**
 * @module client/components/SettingsPage
 * Store brand settings editor — brand color, font, logo, custom CSS.
 *
 * After a successful save, broadcasts the new settings over a BroadcastChannel
 * so any open EditorPage tabs can update their preview CSS without a reload.
 * The channel name is shared with EditorPage — keep them in sync.
 */
import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Loader2, ChevronLeft, Pencil, Trash2, X, Check } from 'lucide-react';
import { ColorInput } from './ColorInput';
import { defaultDesignTokens, type CanvasDesignTokens } from '@/lib/design-tokens';

/** Shared BroadcastChannel name for settings change notifications. */
export const SETTINGS_CHANNEL = 'canvas:settings';

interface StoreSettings {
    brandColor: string | null;
    brandFont: string | null;
    customCss: string | null;
    designTokens: CanvasDesignTokens | null;
    logoUrl: string | null;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(path, init);
    if (!res.ok) {
        const body = await res.json().catch(() => ({ message: res.statusText })) as { message?: string };
        throw new Error(body.message ?? `HTTP ${res.status}`);
    }
    return res.json() as Promise<T>;
}

const FONT_OPTIONS = [
    'Inter, sans-serif',
    'Georgia, serif',
    'Merriweather, serif',
    'Playfair Display, serif',
    'Roboto, sans-serif',
    'Open Sans, sans-serif',
    'Lato, sans-serif',
    'Montserrat, sans-serif',
];

const DEFAULT_TOKENS = defaultDesignTokens('#6366f1', 'Inter, sans-serif');

export function SettingsPage() {
    const [settings, setSettings] = useState<StoreSettings>({
        brandColor: '#6366f1',
        brandFont: 'Inter, sans-serif',
        customCss: null,
        designTokens: DEFAULT_TOKENS,
        logoUrl: null,
    });
    const [isSaving, setIsSaving] = useState(false);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        apiFetch<StoreSettings>('/api/settings')
            .then((s) => setSettings({
                ...s,
                designTokens: s.designTokens ?? defaultDesignTokens(s.brandColor, s.brandFont),
            }))
            .catch((err) => toast.error(`Failed to load settings: ${(err as Error).message}`))
            .finally(() => setIsLoading(false));
    }, []);

    async function save() {
        setIsSaving(true);
        try {
            const updated = await apiFetch<StoreSettings>('/api/settings', {
                method: 'PUT',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(settings),
            });
            setSettings({
                ...updated,
                designTokens: updated.designTokens ?? defaultDesignTokens(updated.brandColor, updated.brandFont),
            });
            toast.success('Settings saved');

            // Notify any open editor tabs so they can update preview CSS without reload.
            // BroadcastChannel is same-origin only — safe to send the full settings object.
            try {
                const ch = new BroadcastChannel(SETTINGS_CHANNEL);
                ch.postMessage({ type: 'updated', settings: {
                    ...updated,
                    designTokens: updated.designTokens ?? defaultDesignTokens(updated.brandColor, updated.brandFont),
                } });
                ch.close();
            } catch {
                // BroadcastChannel unavailable (very old browsers) — silent fallback.
            }
        } catch (err) {
            toast.error(`Save failed: ${(err as Error).message}`);
        } finally {
            setIsSaving(false);
        }
    }

    function updateTokens(updater: (tokens: CanvasDesignTokens) => CanvasDesignTokens) {
        setSettings((current) => ({
            ...current,
            designTokens: updater(current.designTokens ?? defaultDesignTokens(current.brandColor, current.brandFont)),
        }));
    }

    if (isLoading) {
        return (
            <div className="flex h-screen items-center justify-center bg-background">
                <Loader2 size={20} className="animate-spin text-muted-foreground" />
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-background text-foreground">
            <header
                className="flex items-center gap-3 px-6 py-3"
                style={{ borderBottom: '1px solid var(--editor-border)' }}
            >
                <a
                    href="/"
                    className="flex items-center gap-1 text-xs transition"
                    style={{ color: 'var(--editor-text-muted)' }}
                >
                    <ChevronLeft size={14} />
                    Pages
                </a>
                <span style={{ color: 'var(--editor-border-strong)' }}>/</span>
                <h1 className="text-sm font-semibold text-foreground">Brand Settings</h1>
            </header>

            <main className="mx-auto max-w-xl px-6 py-8 space-y-6">
                {/* Brand color */}
                <SettingField label="Brand Color">
                    <ColorInput
                        value={settings.brandColor ?? '#6366f1'}
                        onChange={(hex) => setSettings((s) => ({ ...s, brandColor: hex }))}
                    />
                </SettingField>

                {/* Brand font */}
                <SettingField label="Brand Font">
                    <select
                        value={settings.brandFont ?? ''}
                        onChange={(e) => setSettings((s) => ({ ...s, brandFont: e.target.value }))}
                        className="w-full rounded-md px-3 py-2 text-xs outline-none transition"
                        style={settingInputStyle}
                    >
                        {FONT_OPTIONS.map((f) => (
                            <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>
                        ))}
                    </select>
                </SettingField>

                {/* Design tokens */}
                <section className="space-y-4 pt-4" style={{ borderTop: '1px solid var(--editor-border)' }}>
                    <div>
                        <h2 className="text-sm font-semibold text-foreground">Design Tokens</h2>
                        <p className="mt-1 text-xs text-muted-foreground">
                            Reusable CSS variables for Canvas blocks, classes, and published pages.
                        </p>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                        {[
                            ['primary', 'Primary'],
                            ['secondary', 'Secondary'],
                            ['accent', 'Accent'],
                            ['text', 'Text'],
                            ['background', 'Background'],
                        ].map(([key, label]) => (
                            <label key={key} className="space-y-1.5">
                                <span className="text-xs font-medium text-muted-foreground">{label}</span>
                                <ColorInput
                                    value={settings.designTokens?.colors[key as keyof CanvasDesignTokens['colors']] ?? '#000000'}
                                    onChange={(hex) => updateTokens((tokens) => ({
                                        ...tokens,
                                        colors: { ...tokens.colors, [key]: hex },
                                    }))}
                                    swatches={Object.values(settings.designTokens?.colors ?? {}).filter(Boolean) as string[]}
                                />
                            </label>
                        ))}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                        <label className="space-y-1.5">
                            <span className="text-xs font-medium text-muted-foreground">Heading Font</span>
                            <select
                                value={settings.designTokens?.typography.headingFont ?? ''}
                                onChange={(event) => updateTokens((tokens) => ({
                                    ...tokens,
                                    typography: { ...tokens.typography, headingFont: event.target.value },
                                }))}
                                className="w-full rounded-md px-3 py-2 text-xs outline-none transition"
                                style={settingInputStyle}
                            >
                                {FONT_OPTIONS.map((font) => (
                                    <option key={font} value={font} style={{ fontFamily: font }}>{font}</option>
                                ))}
                            </select>
                        </label>
                        <label className="space-y-1.5">
                            <span className="text-xs font-medium text-muted-foreground">Body Font</span>
                            <select
                                value={settings.designTokens?.typography.bodyFont ?? ''}
                                onChange={(event) => updateTokens((tokens) => ({
                                    ...tokens,
                                    typography: { ...tokens.typography, bodyFont: event.target.value },
                                }))}
                                className="w-full rounded-md px-3 py-2 text-xs outline-none transition"
                                style={settingInputStyle}
                            >
                                {FONT_OPTIONS.map((font) => (
                                    <option key={font} value={font} style={{ fontFamily: font }}>{font}</option>
                                ))}
                            </select>
                        </label>
                    </div>

                    {/* Custom Google Fonts */}
                    <SettingField
                        label="Custom Fonts (Google Fonts)"
                        hint="Enter font names from Google Fonts, one per line. They will be loaded via Google CDN in the editor and on published pages — no hosting needed."
                    >
                        <textarea
                            value={(settings.designTokens?.typography.customFonts ?? []).join('\n')}
                            onChange={(e) => {
                                const names = e.target.value
                                    .split('\n')
                                    .map((s) => s.trim())
                                    .filter(Boolean);
                                updateTokens((tokens) => ({
                                    ...tokens,
                                    typography: { ...tokens.typography, customFonts: names },
                                }));
                            }}
                            rows={3}
                            className="w-full resize-none rounded-md px-3 py-2 text-xs outline-none transition"
                            style={settingInputStyle}
                            placeholder={"Playfair Display\nDM Sans\nSpace Grotesk"}
                        />
                        {(settings.designTokens?.typography.customFonts ?? []).length > 0 && (
                            <p className="mt-1.5 text-[10px]" style={{ color: 'var(--editor-text-faint)' }}>
                                Preview:{' '}
                                {(settings.designTokens?.typography.customFonts ?? []).map((f) => (
                                    <span key={f} style={{ fontFamily: `"${f}", sans-serif`, marginRight: 8 }}>{f}</span>
                                ))}
                            </p>
                        )}
                    </SettingField>

                    <div className="grid gap-3 sm:grid-cols-3">
                        {[
                            ['sectionPadding', 'Section Padding'],
                            ['contentWidth', 'Content Width'],
                            ['radius', 'Radius'],
                        ].map(([key, label]) => (
                            <label key={key} className="space-y-1.5">
                                <span className="text-xs font-medium text-muted-foreground">{label}</span>
                                <input
                                    type="text"
                                    value={settings.designTokens?.layout[key as keyof CanvasDesignTokens['layout']] ?? ''}
                                    onChange={(event) => updateTokens((tokens) => ({
                                        ...tokens,
                                        layout: { ...tokens.layout, [key]: event.target.value },
                                    }))}
                                    className="w-full rounded-md px-3 py-2 text-xs outline-none transition"
                                    style={settingInputStyle}
                                />
                            </label>
                        ))}
                    </div>
                </section>

                {/* Custom CSS */}
                <SettingField
                    label="Custom Preview CSS"
                    hint="Injected into the editor preview only — not included in published pages."
                >
                    <textarea
                        value={settings.customCss ?? ''}
                        onChange={(e) => setSettings((s) => ({ ...s, customCss: e.target.value }))}
                        rows={6}
                        className="w-full resize-y rounded-md px-3 py-2 font-mono text-xs outline-none transition"
                        style={settingInputStyle}
                        placeholder="/* Custom CSS for the editor preview */"
                    />
                </SettingField>

                <button
                    onClick={save}
                    disabled={isSaving}
                    className="flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium text-white transition disabled:opacity-50"
                    style={{ background: 'var(--editor-accent)' }}
                    onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-accent-hover)'; }}
                    onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-accent)'; }}
                >
                    {isSaving && <Loader2 size={14} className="animate-spin" />}
                    Save settings
                </button>

                {/* My Styles — store-level class library managed from editor ClassPanel */}
                <div style={{ borderTop: '1px solid var(--editor-border)' }} className="pt-6">
                    <StoreClassLibrary />
                </div>
            </main>
        </div>
    );
}

// ── Internal helpers ──────────────────────────────────────────────────────────

const settingInputStyle: React.CSSProperties = {
    background: 'var(--editor-surface-raised)',
    border: '1px solid var(--editor-border)',
    color: 'var(--editor-text)',
};

function SettingField({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
    return (
        <div className="space-y-1.5">
            <label className="block text-xs font-medium text-muted-foreground">{label}</label>
            {children}
            {hint && <p className="text-[10px] leading-4 text-muted-foreground">{hint}</p>}
        </div>
    );
}

// ── Store Class Library ───────────────────────────────────────────────────────

/** Shape returned by GET /api/classes. Mirrors the server-side StoreClassRecord. */
interface StoreClassRecord {
    id: string;
    label: string;
    createdAt: string;
    updatedAt: string;
    cssRules: unknown[];
}

/**
 * Lists store-level reusable CSS classes published from the editor.
 * Merchants can rename or delete classes here without opening any specific page.
 * All writes go through the existing /api/classes CRUD routes.
 */
function StoreClassLibrary() {
    const [classes, setClasses] = useState<StoreClassRecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editLabel, setEditLabel] = useState('');
    const editInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        apiFetch<StoreClassRecord[]>('/api/classes')
            .then(setClasses)
            .catch(() => { /* non-fatal — empty state covers the error */ })
            .finally(() => setLoading(false));
    }, []);

    function startEdit(cls: StoreClassRecord) {
        setEditingId(cls.id);
        setEditLabel(cls.label);
        window.setTimeout(() => editInputRef.current?.focus(), 0);
    }

    async function commitEdit(id: string) {
        const trimmed = editLabel.trim();
        if (!trimmed) { setEditingId(null); return; }
        try {
            await apiFetch(`/api/classes/${id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ label: trimmed }),
            });
            setClasses((prev) => prev.map((c) => c.id === id ? { ...c, label: trimmed } : c));
        } catch {
            toast.error('Failed to rename class');
        } finally {
            setEditingId(null);
        }
    }

    async function deleteClass(id: string, label: string) {
        if (!window.confirm(`Delete "${label}"? Pages that already imported this class keep their local copy.`)) return;
        try {
            await apiFetch(`/api/classes/${id}`, { method: 'DELETE' });
            setClasses((prev) => prev.filter((c) => c.id !== id));
            toast.success('Class removed from store library');
        } catch {
            toast.error('Failed to delete class');
        }
    }

    return (
        <div className="space-y-3">
            <div>
                <h2 className="text-sm font-semibold" style={{ color: 'var(--editor-text)' }}>My Styles</h2>
                <p className="mt-1 text-xs" style={{ color: 'var(--editor-text-muted)' }}>
                    Reusable CSS classes published from the editor. Changes here affect all pages using these classes on the next publish.
                </p>
            </div>

            {loading && (
                <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--editor-text-faint)' }}>
                    <Loader2 size={12} className="animate-spin" />
                    Loading…
                </div>
            )}

            {!loading && classes.length === 0 && (
                <p className="text-xs" style={{ color: 'var(--editor-text-faint)' }}>
                    No store classes yet. Apply a class in the editor and use &ldquo;Publish to store library&rdquo; to make it available here.
                </p>
            )}

            {!loading && classes.length > 0 && (
                <ul className="space-y-1.5">
                    {classes.map((cls) => (
                        <li
                            key={cls.id}
                            className="flex items-center gap-2 rounded-md px-3 py-2"
                            style={{ background: 'var(--editor-surface-raised)', border: '1px solid var(--editor-border)' }}
                        >
                            <code
                                className="shrink-0 rounded px-1.5 py-0.5 text-[10px]"
                                style={{ background: 'var(--editor-surface)', color: 'var(--editor-text-muted)', border: '1px solid var(--editor-border)' }}
                            >
                                {cls.id}
                            </code>

                            {editingId === cls.id ? (
                                <input
                                    ref={editInputRef}
                                    value={editLabel}
                                    onChange={(e) => setEditLabel(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') void commitEdit(cls.id);
                                        if (e.key === 'Escape') setEditingId(null);
                                    }}
                                    onBlur={() => void commitEdit(cls.id)}
                                    className="min-w-0 flex-1 rounded px-2 py-0.5 text-xs outline-none"
                                    style={settingInputStyle}
                                />
                            ) : (
                                <span className="min-w-0 flex-1 truncate text-xs" style={{ color: 'var(--editor-text)' }}>
                                    {cls.label}
                                </span>
                            )}

                            <time
                                className="shrink-0 text-[10px]"
                                style={{ color: 'var(--editor-text-faint)' }}
                                title={new Date(cls.updatedAt).toLocaleString()}
                                dateTime={cls.updatedAt}
                            >
                                {new Date(cls.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                            </time>

                            {editingId === cls.id ? (
                                <>
                                    <button type="button" onClick={() => void commitEdit(cls.id)} className="shrink-0 rounded p-0.5 transition hover:opacity-70" title="Save" style={{ color: '#059669' }}>
                                        <Check size={13} />
                                    </button>
                                    <button type="button" onClick={() => setEditingId(null)} className="shrink-0 rounded p-0.5 transition hover:opacity-70" title="Cancel" style={{ color: 'var(--editor-text-faint)' }}>
                                        <X size={13} />
                                    </button>
                                </>
                            ) : (
                                <>
                                    <button type="button" onClick={() => startEdit(cls)} className="shrink-0 rounded p-0.5 transition hover:opacity-70" title="Rename" style={{ color: 'var(--editor-text-muted)' }}>
                                        <Pencil size={13} />
                                    </button>
                                    <button type="button" onClick={() => void deleteClass(cls.id, cls.label)} className="shrink-0 rounded p-0.5 transition hover:opacity-70" title="Delete" style={{ color: '#ef4444' }}>
                                        <Trash2 size={13} />
                                    </button>
                                </>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
