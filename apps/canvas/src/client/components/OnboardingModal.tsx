/**
 * @module client/components/OnboardingModal
 * First-run setup wizard shown when a merchant's store has no brand settings yet.
 * Uses --editor-* CSS variables for consistent light/dark theming.
 */
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Loader2, ChevronRight, Upload, Check, X } from 'lucide-react';
import { ColorInput } from './ColorInput';

interface OnboardingModalProps {
    onComplete: () => void;
}

interface SettingsPayload {
    brandColor: string;
    brandFont: string;
    logoUrl?: string | null;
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
    { label: 'Inter (Modern Sans)', value: 'Inter, sans-serif' },
    { label: 'Roboto (Friendly Sans)', value: 'Roboto, sans-serif' },
    { label: 'Montserrat (Bold Sans)', value: 'Montserrat, sans-serif' },
    { label: 'Open Sans (Neutral)', value: 'Open Sans, sans-serif' },
    { label: 'Lato (Clean Sans)', value: 'Lato, sans-serif' },
    { label: 'Georgia (Classic Serif)', value: 'Georgia, serif' },
    { label: 'Merriweather (Editorial)', value: 'Merriweather, serif' },
    { label: 'Playfair Display (Elegant)', value: 'Playfair Display, serif' },
];

const STEP_COUNT = 3;

export function OnboardingModal({ onComplete }: OnboardingModalProps) {
    const [step, setStep] = useState(1);
    const [brandColor, setBrandColor] = useState('#6366f1');
    const [brandFont, setBrandFont] = useState('Inter, sans-serif');
    const [logoUrl, setLogoUrl] = useState<string | null>(null);
    const [isUploading, setIsUploading] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    async function handleLogoUpload(file: File) {
        setIsUploading(true);
        try {
            const { uploadUrl, cdnUrl } = await apiFetch<{ uploadUrl: string; cdnUrl: string }>(
                '/api/settings/logo-upload-url',
                { method: 'POST' },
            );
            const res = await fetch(uploadUrl, { method: 'PUT', headers: { 'content-type': file.type }, body: file });
            if (!res.ok) throw new Error('Upload failed');
            setLogoUrl(cdnUrl);
            toast.success('Logo uploaded');
        } catch (err) {
            toast.error((err as Error).message, { duration: Infinity });
        } finally {
            setIsUploading(false);
        }
    }

    async function finish() {
        setIsSaving(true);
        try {
            const payload: SettingsPayload = { brandColor, brandFont, logoUrl };
            await apiFetch('/api/settings', {
                method: 'PUT',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(payload),
            });
            onComplete();
        } catch (err) {
            toast.error(`Failed to save settings: ${(err as Error).message}`, { duration: Infinity });
        } finally {
            setIsSaving(false);
        }
    }

    async function skip() {
        setIsSaving(true);
        try {
            await apiFetch('/api/settings', {
                method: 'PUT',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ brandColor: '#6366f1', brandFont: 'Inter, sans-serif' }),
            });
        } catch { /* non-fatal */ } finally {
            setIsSaving(false);
            onComplete();
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ background: 'rgb(0 0 0 / 0.7)' }}>
            <div
                className="w-full max-w-md overflow-hidden rounded-2xl shadow-2xl"
                style={{ background: 'var(--editor-surface)', border: '1px solid var(--editor-border)' }}
            >
                {/* Header */}
                <div
                    className="px-6 py-5"
                    style={{ background: 'var(--editor-accent-subtle)', borderBottom: '1px solid var(--editor-border)' }}
                >
                    <div className="flex items-center justify-between">
                        <div>
                            <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--editor-accent)' }}>
                                Welcome to Canvas
                            </p>
                            <h2 className="mt-0.5 text-lg font-semibold" style={{ color: 'var(--editor-text)' }}>Set up your brand</h2>
                        </div>
                        <button
                            onClick={skip}
                            disabled={isSaving}
                            className="flex items-center gap-1 text-xs transition"
                            style={{ color: 'var(--editor-text-muted)' }}
                        >
                            <X size={14} />
                            Skip
                        </button>
                    </div>
                    {/* Step progress */}
                    <div className="mt-4 flex gap-1.5">
                        {Array.from({ length: STEP_COUNT }, (_, i) => (
                            <div
                                key={i}
                                className="h-1 flex-1 rounded-full transition-colors"
                                style={{ background: i + 1 <= step ? 'var(--editor-accent)' : 'var(--editor-border-strong)' }}
                            />
                        ))}
                    </div>
                </div>

                {/* Step content */}
                <div className="min-h-56 px-6 py-6">
                    {step === 1 && (
                        <div className="space-y-4">
                            <div>
                                <p className="text-sm font-medium" style={{ color: 'var(--editor-text)' }}>What's your primary brand color?</p>
                                <p className="mt-0.5 text-xs" style={{ color: 'var(--editor-text-muted)' }}>Used for buttons, links, and accents in your pages.</p>
                            </div>
                            <ColorInput
                                value={brandColor}
                                onChange={setBrandColor}
                                swatches={['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899']}
                            />
                            <div>
                                <p className="mb-2 text-[10px]" style={{ color: 'var(--editor-text-faint)' }}>Quick picks</p>
                                <div className="flex gap-2">
                                    {['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899'].map((c) => (
                                        <button
                                            key={c}
                                            onClick={() => setBrandColor(c)}
                                            style={{ background: c, borderColor: brandColor === c ? 'white' : 'transparent' }}
                                            className={`h-7 w-7 rounded-full border-2 transition ${brandColor === c ? 'scale-110' : 'hover:scale-105'}`}
                                            title={c}
                                        />
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}

                    {step === 2 && (
                        <div className="space-y-4">
                            <div>
                                <p className="text-sm font-medium" style={{ color: 'var(--editor-text)' }}>Choose a brand font</p>
                                <p className="mt-0.5 text-xs" style={{ color: 'var(--editor-text-muted)' }}>Sets the preview typography inside the editor.</p>
                            </div>
                            <div className="space-y-2 max-h-64 overflow-y-auto">
                                {FONT_OPTIONS.map((opt) => (
                                    <button
                                        key={opt.value}
                                        onClick={() => setBrandFont(opt.value)}
                                        style={{ fontFamily: opt.value, borderColor: brandFont === opt.value ? 'var(--editor-accent)' : 'var(--editor-border)', background: brandFont === opt.value ? 'var(--editor-accent-subtle)' : 'var(--editor-surface-raised)', color: 'var(--editor-text)' }}
                                        className="flex w-full items-center justify-between rounded-lg border px-4 py-2.5 text-sm transition"
                                    >
                                        <span>{opt.label}</span>
                                        {brandFont === opt.value && <Check size={14} style={{ color: 'var(--editor-accent)' }} />}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {step === 3 && (
                        <div className="space-y-4">
                            <div>
                                <p className="text-sm font-medium" style={{ color: 'var(--editor-text)' }}>
                                    Upload your logo <span style={{ color: 'var(--editor-text-faint)', fontWeight: 400 }}>(optional)</span>
                                </p>
                                <p className="mt-0.5 text-xs" style={{ color: 'var(--editor-text-muted)' }}>
                                    You can skip this and add it later in Settings.
                                </p>
                            </div>
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                onChange={(e) => { const f = e.target.files?.[0]; if (f) handleLogoUpload(f); }}
                            />
                            {logoUrl ? (
                                <div
                                    className="flex items-center gap-4 rounded-lg p-3"
                                    style={{ border: '1px solid rgb(16 185 129 / 0.3)', background: 'rgb(16 185 129 / 0.06)' }}
                                >
                                    <img src={logoUrl} alt="Logo" className="h-10 w-auto rounded object-contain" />
                                    <div className="flex-1 min-w-0">
                                        <p className="text-xs font-medium" style={{ color: '#059669' }}>Logo uploaded</p>
                                        <button onClick={() => setLogoUrl(null)} className="text-[10px] transition" style={{ color: 'var(--editor-text-faint)' }}>Remove</button>
                                    </div>
                                </div>
                            ) : (
                                <button
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={isUploading}
                                    className="flex w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed py-8 text-sm transition disabled:opacity-50"
                                    style={{ borderColor: 'var(--editor-border-strong)', color: 'var(--editor-text-muted)' }}
                                >
                                    {isUploading ? <Loader2 size={20} className="animate-spin" /> : <Upload size={20} />}
                                    <span className="text-xs">{isUploading ? 'Uploading…' : 'Click to upload logo'}</span>
                                </button>
                            )}
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div
                    className="flex items-center justify-between px-6 py-4"
                    style={{ borderTop: '1px solid var(--editor-border)' }}
                >
                    <button
                        onClick={() => setStep((s) => s - 1)}
                        disabled={step === 1}
                        className="text-xs transition disabled:opacity-30"
                        style={{ color: 'var(--editor-text-muted)' }}
                    >
                        ← Back
                    </button>
                    {step < STEP_COUNT ? (
                        <button
                            onClick={() => setStep((s) => s + 1)}
                            className="flex items-center gap-1.5 rounded-md px-4 py-2 text-sm font-medium text-white transition"
                            style={{ background: 'var(--editor-accent)' }}
                        >
                            Next <ChevronRight size={14} />
                        </button>
                    ) : (
                        <button
                            onClick={finish}
                            disabled={isSaving || isUploading}
                            className="flex items-center gap-1.5 rounded-md px-4 py-2 text-sm font-medium text-white transition disabled:opacity-50"
                            style={{ background: 'var(--editor-accent)' }}
                        >
                            {isSaving && <Loader2 size={13} className="animate-spin" />}
                            {isSaving ? 'Saving…' : 'Finish setup'}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
