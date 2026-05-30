/**
 * @module client/components/editor/StylePresetPanel
 * Sidebar panel for applying built-in style presets.
 *
 * Applying a preset creates a generated Canvas class and selects that class as
 * the style target, so subsequent edits are reusable instead of inline.
 * Uses --editor-* CSS variables for consistent theming.
 */
import { useMemo, useState } from 'react';
import type { Component, Editor as GrapesEditor } from 'grapesjs';
import { Save, Trash2, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import {
    deleteComponentStylePreset,
    getComponentPresetType,
    getComponentStylePresets,
    saveComponentStylePreset,
    STYLE_PRESETS,
} from './style-presets';

interface StylePresetPanelProps {
    editor: GrapesEditor | null;
    component: Component | null;
    canUseClasses: boolean;
}

export function StylePresetPanel({ editor, component, canUseClasses }: StylePresetPanelProps) {
    const [presetName, setPresetName] = useState('');
    const [version, setVersion] = useState(0);
    const componentType = component ? getComponentPresetType(component) : '';
    const savedPresets = useMemo(() => {
        if (!editor || !componentType) return [];
        return getComponentStylePresets(editor).filter((p) => p.componentType === componentType);
    }, [editor, componentType, version]);

    if (!editor || !component || !canUseClasses) return null;

    function handleSavePreset() {
        if (!editor || !component || !presetName.trim()) return;
        const preset = saveComponentStylePreset(editor, component, presetName);
        if (!preset) {
            toast.error('Add styles to this element before saving a preset.');
            return;
        }
        setPresetName('');
        setVersion((v) => v + 1);
        toast.success(`Saved "${preset.label}" for this component type`);
    }

    function handleDeletePreset(presetId: string) {
        if (!editor) return;
        deleteComponentStylePreset(editor, presetId);
        setVersion((v) => v + 1);
    }

    return (
        <div className="px-3 py-3" style={{ borderBottom: '1px solid var(--editor-border)' }}>
            {/* Header */}
            <div className="mb-2 flex items-center gap-1.5">
                <Wand2 size={11} style={{ color: 'var(--editor-text-faint)' }} />
                <p className="text-[9px] font-bold uppercase tracking-widest" style={{ color: 'var(--editor-text-faint)' }}>
                    Presets
                </p>
            </div>

            {/* Save current as preset */}
            <form
                className="mb-2 flex gap-1.5"
                onSubmit={(e) => { e.preventDefault(); handleSavePreset(); }}
            >
                <input
                    type="text"
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    placeholder="Save current style…"
                    maxLength={50}
                    className="flex-1 min-w-0 rounded px-2 py-1.5 text-xs outline-none transition"
                    style={{
                        background: 'var(--editor-surface-raised)',
                        border: '1px solid var(--editor-border)',
                        color: 'var(--editor-text)',
                    }}
                    onFocus={(e) => { e.currentTarget.style.borderColor = 'var(--editor-accent)'; }}
                    onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--editor-border)'; }}
                />
                <button
                    type="submit"
                    disabled={!presetName.trim()}
                    title="Save current element style as a preset"
                    className="rounded px-2 transition disabled:cursor-not-allowed disabled:opacity-40"
                    style={{ border: '1px solid var(--editor-border)', color: 'var(--editor-text-muted)' }}
                >
                    <Save size={13} />
                </button>
            </form>

            {/* Saved presets for this component type */}
            {savedPresets.length > 0 && (
                <div className="mb-3">
                    <p className="mb-1.5 text-[9px]" style={{ color: 'var(--editor-text-faint)' }}>Saved for this component</p>
                    <div className="space-y-1">
                        {savedPresets.map((preset) => (
                            <div
                                key={preset.id}
                                className="flex items-center gap-1 rounded px-2 py-1.5"
                                style={{ background: 'var(--editor-surface-raised)', border: '1px solid var(--editor-border)' }}
                            >
                                <button
                                    type="button"
                                    onClick={() => editor.runCommand('canvas:apply-component-style-preset', { component, preset })}
                                    className="flex-1 min-w-0 truncate text-left text-[11px] transition"
                                    style={{ color: 'var(--editor-text-secondary)' }}
                                    title={`Apply ${preset.label}`}
                                >
                                    {preset.label}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleDeletePreset(preset.id)}
                                    title="Delete preset"
                                    className="rounded p-1 transition"
                                    style={{ color: 'var(--editor-text-faint)' }}
                                    onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#ef4444'; }}
                                    onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = 'var(--editor-text-faint)'; }}
                                >
                                    <Trash2 size={11} />
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Built-in preset grid */}
            <div className="grid grid-cols-2 gap-1.5">
                {STYLE_PRESETS.map((preset) => (
                    <button
                        key={preset.id}
                        type="button"
                        onClick={() => editor.runCommand('canvas:apply-style-preset', { component, presetId: preset.id })}
                        title={preset.description}
                        className="min-h-12 rounded px-2 py-2 text-left transition"
                        style={{ border: '1px solid var(--editor-border)', background: 'var(--editor-surface-raised)' }}
                        onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--editor-accent)'; }}
                        onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--editor-border)'; }}
                    >
                        <span className="block truncate text-[11px] font-medium" style={{ color: 'var(--editor-text)' }}>
                            {preset.label}
                        </span>
                        <span className="mt-0.5 block line-clamp-2 text-[9px] leading-3" style={{ color: 'var(--editor-text-faint)' }}>
                            {preset.description}
                        </span>
                    </button>
                ))}
            </div>
        </div>
    );
}
