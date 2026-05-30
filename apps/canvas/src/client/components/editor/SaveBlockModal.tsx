/**
 * @module client/components/editor/SaveBlockModal
 * Modal for saving the selected GrapesJS component as a reusable custom block.
 * Uses --editor-* CSS variables for consistent theming.
 */
import { useRef, useState } from 'react';
import type { Editor as GrapesEditor } from 'grapesjs';
import { toast } from 'sonner';
import { Loader2, X, BookmarkPlus } from 'lucide-react';

interface SaveBlockModalProps {
    editor: GrapesEditor;
    onSaved: () => void;
    onClose: () => void;
}

function generateSvgThumbnail(name: string): string {
    const initials = name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60" viewBox="0 0 80 60">
  <rect width="80" height="60" rx="6" fill="#f3f4f6"/>
  <rect x="8" y="8" width="64" height="8" rx="2" fill="#e5e7eb"/>
  <rect x="8" y="22" width="44" height="6" rx="2" fill="#e5e7eb"/>
  <rect x="8" y="34" width="56" height="6" rx="2" fill="#e5e7eb"/>
  <text x="40" y="54" font-family="sans-serif" font-size="9" fill="#6366f1" text-anchor="middle" font-weight="600">${initials}</text>
</svg>`;
    return `data:image/svg+xml;base64,${btoa(svg)}`;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(path, init);
    if (!res.ok) {
        const body = await res.json().catch(() => ({ message: res.statusText })) as { message?: string };
        throw new Error(body.message ?? `HTTP ${res.status}`);
    }
    return res.json() as Promise<T>;
}

export function SaveBlockModal({ editor, onSaved, onClose }: SaveBlockModalProps) {
    const [name, setName] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    const componentJsonRef = useRef<unknown>(() => {
        const selected = editor.getSelected();
        return selected ? selected.toJSON() : null;
    });
    if (typeof componentJsonRef.current === 'function') {
        componentJsonRef.current = (componentJsonRef.current as () => unknown)();
    }
    const componentJson = componentJsonRef.current;

    async function handleSave(e: React.FormEvent) {
        e.preventDefault();
        if (!name.trim() || !componentJson) return;
        setIsSaving(true);
        try {
            await apiFetch('/api/custom-blocks', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ name: name.trim(), componentJson, thumbnail: generateSvgThumbnail(name.trim()) }),
            });
            toast.success(`"${name.trim()}" saved to My Blocks`);
            onSaved();
            onClose();
        } catch (err) {
            toast.error((err as Error).message, { duration: Infinity });
        } finally {
            setIsSaving(false);
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgb(0 0 0 / 0.5)' }}>
            <div
                className="w-80 rounded-xl shadow-2xl"
                style={{ background: 'var(--editor-surface)', border: '1px solid var(--editor-border)' }}
            >
                <div
                    className="flex items-center justify-between px-4 py-3"
                    style={{ borderBottom: '1px solid var(--editor-border)' }}
                >
                    <div className="flex items-center gap-2">
                        <BookmarkPlus size={15} style={{ color: 'var(--editor-accent)' }} />
                        <span className="text-sm font-medium" style={{ color: 'var(--editor-text)' }}>Save as block</span>
                    </div>
                    <button
                        onClick={onClose}
                        className="rounded p-1 transition"
                        style={{ color: 'var(--editor-text-faint)' }}
                    >
                        <X size={14} />
                    </button>
                </div>

                {!componentJson ? (
                    <div className="px-4 py-6 text-center text-xs" style={{ color: 'var(--editor-text-muted)' }}>
                        Select a component in the editor first, then save it as a reusable block.
                    </div>
                ) : (
                    <form onSubmit={handleSave} className="flex flex-col gap-3 px-4 py-4">
                        <div>
                            <label className="mb-1.5 block text-xs" style={{ color: 'var(--editor-text-muted)' }}>Block name</label>
                            <input
                                autoFocus
                                type="text"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder="e.g. Hero with CTA"
                                maxLength={60}
                                className="w-full rounded-md px-3 py-2 text-sm outline-none transition"
                                style={{
                                    background: 'var(--editor-surface-raised)',
                                    border: '1px solid var(--editor-border)',
                                    color: 'var(--editor-text)',
                                }}
                                onFocus={(e) => { e.currentTarget.style.borderColor = 'var(--editor-accent)'; }}
                                onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--editor-border)'; }}
                            />
                        </div>
                        <div className="flex justify-end gap-2 pt-1">
                            <button
                                type="button"
                                onClick={onClose}
                                className="rounded-md px-3 py-1.5 text-xs transition"
                                style={{ color: 'var(--editor-text-muted)' }}
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={isSaving || !name.trim()}
                                className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-white transition disabled:cursor-not-allowed disabled:opacity-50"
                                style={{ background: 'var(--editor-accent)' }}
                            >
                                {isSaving && <Loader2 size={11} className="animate-spin" />}
                                {isSaving ? 'Saving…' : 'Save block'}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </div>
    );
}
