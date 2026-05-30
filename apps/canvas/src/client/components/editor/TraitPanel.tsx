/**
 * @module client/components/editor/TraitPanel
 * Custom React trait panel for Canvas editor.
 *
 * Replaces GrapesJS's built-in trait view rendering. Reads trait definitions
 * directly from the selected GrapesJS component model and renders styled inputs.
 * Uses --editor-* CSS variables for consistent light/dark theming.
 *
 * Supported trait types:
 *   text, textarea, select, button, catalog-picker
 */
import { useEffect, useState, useCallback } from 'react';
import type { Editor as GrapesEditor, Component } from 'grapesjs';
import { Database, SlidersHorizontal } from 'lucide-react';
import { CatalogPickerModal, type CatalogPickerKind } from './CatalogPickerModal';

export const TRAIT_COMPONENT_TYPES = new Set([
    'ap-image', 'ap-video', 'ap-map', 'ap-gallery', 'ap-form-embed',
    'ap-product-card', 'ap-product-grid', 'ap-category-tiles', 'ap-brand-strip',
]);

interface TraitDef {
    type: string;
    name: string;
    label: string | false;
    placeholder?: string;
    options?: { id: string; label: string }[];
    text?: string;
    changeProp?: boolean;
    command?: (ed: GrapesEditor) => void;
    catalogKind?: CatalogPickerKind;
    multiple?: boolean;
}

type TraitModelLike = { get: (name: string) => unknown };

interface TraitPanelProps {
    editor: GrapesEditor | null;
    component: Component | null;
}

function getTraitValue(component: Component, trait: TraitDef): string {
    if (trait.changeProp) return String(component.get(trait.name as Parameters<Component['get']>[0]) ?? '');
    return String(component.getAttributes()[trait.name] ?? '');
}

function setTraitValue(component: Component, trait: TraitDef, value: string) {
    if (trait.changeProp) {
        (component as Component & { set(k: string, v: unknown): void }).set(trait.name, value);
    } else {
        component.addAttributes({ [trait.name]: value });
    }
}

export function TraitPanel({ editor, component }: TraitPanelProps) {
    const [, forceUpdate] = useState(0);

    useEffect(() => {
        if (!component) return;
        const onChange = () => forceUpdate((n) => n + 1);
        component.on('change', onChange);
        return () => { component.off('change', onChange); };
    }, [component]);

    if (!component || !TRAIT_COMPONENT_TYPES.has(component.get('type') as string)) return null;

    const traitModels = component.getTraits();
    if (!traitModels || traitModels.length === 0) return null;

    const traits = traitModels.map((traitModel) => {
        const t = traitModel as unknown as TraitModelLike;
        return {
            type: (t.get('type') as string | undefined) ?? 'text',
            name: (t.get('name') as string | undefined) ?? '',
            label: (t.get('label') as string | false | undefined) ?? '',
            placeholder: t.get('placeholder') as string | undefined,
            options: t.get('options') as { id: string; label: string }[] | undefined,
            text: t.get('text') as string | undefined,
            changeProp: Boolean(t.get('changeProp')),
            command: t.get('command') as ((ed: GrapesEditor) => void) | undefined,
            catalogKind: t.get('catalogKind') as CatalogPickerKind | undefined,
            multiple: Boolean(t.get('multiple')),
        };
    }) as TraitDef[];

    return (
        <div style={{ borderBottom: '1px solid var(--editor-border)' }}>
            <div className="flex items-center gap-1.5 px-3 py-2">
                <SlidersHorizontal size={11} style={{ color: 'var(--editor-text-faint)' }} />
                <p className="text-[9px] font-bold uppercase tracking-widest" style={{ color: 'var(--editor-text-faint)' }}>
                    Content
                </p>
            </div>
            <div className="flex flex-col gap-3 px-3 pb-3">
                {traits.map((trait) => (
                    <TraitField key={trait.name || trait.text} trait={trait} component={component} editor={editor} />
                ))}
            </div>
        </div>
    );
}

interface TraitFieldProps {
    trait: TraitDef;
    component: Component;
    editor: GrapesEditor | null;
}

const inputStyle = {
    background: 'var(--editor-surface-raised)',
    border: '1px solid var(--editor-border)',
    color: 'var(--editor-text)',
};

function TraitField({ trait, component, editor }: TraitFieldProps) {
    const [showCatalogPicker, setShowCatalogPicker] = useState(false);
    const value = trait.type !== 'button' ? getTraitValue(component, trait) : '';

    const handleChange = useCallback((newValue: string) => {
        setTraitValue(component, trait, newValue);
    }, [component, trait]);

    const labelEl = trait.label !== false && trait.label ? (
        <label className="text-[10px] font-medium" style={{ color: 'var(--editor-text-muted)' }}>{trait.label}</label>
    ) : null;

    const onFocus = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        e.currentTarget.style.borderColor = 'var(--editor-accent)';
    };
    const onBlur = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        e.currentTarget.style.borderColor = 'var(--editor-border)';
    };

    if (trait.type === 'button') {
        return (
            <button
                onClick={() => { if (trait.command && editor) trait.command(editor); }}
                className="w-full rounded px-2 py-1.5 text-left text-[11px] transition"
                style={{ ...inputStyle, cursor: 'pointer' }}
                onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-surface-hover)'; }}
                onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-surface-raised)'; }}
            >
                {trait.text ?? 'Action'}
            </button>
        );
    }

    if (trait.type === 'catalog-picker' && trait.catalogKind) {
        const selectedIds = value.split(',').map((p) => Number.parseInt(p.trim(), 10)).filter((id) => Number.isInteger(id) && id > 0);
        return (
            <div className="flex flex-col gap-1">
                {labelEl}
                <button
                    onClick={() => setShowCatalogPicker(true)}
                    className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-[11px] transition"
                    style={inputStyle}
                >
                    <span className="flex min-w-0 items-center gap-1.5">
                        <Database size={11} className="shrink-0" style={{ color: 'var(--editor-text-faint)' }} />
                        <span className="truncate" style={{ color: selectedIds.length > 0 ? 'var(--editor-text)' : 'var(--editor-text-faint)' }}>
                            {selectedIds.length > 0 ? `${selectedIds.length} selected` : (trait.placeholder ?? 'Choose from BigCommerce')}
                        </span>
                    </span>
                    {selectedIds.length > 0 && (
                        <span className="text-[10px]" style={{ color: 'var(--editor-text-faint)' }}>
                            {selectedIds.join(', ')}
                        </span>
                    )}
                </button>
                {showCatalogPicker && (
                    <CatalogPickerModal
                        kind={trait.catalogKind}
                        multiple={trait.multiple}
                        selectedIds={selectedIds}
                        onApply={(ids) => { handleChange(ids.join(',')); setShowCatalogPicker(false); }}
                        onClose={() => setShowCatalogPicker(false)}
                    />
                )}
            </div>
        );
    }

    if (trait.type === 'select') {
        return (
            <div className="flex flex-col gap-1">
                {labelEl}
                <select
                    value={value}
                    onChange={(e) => handleChange(e.target.value)}
                    onFocus={onFocus}
                    onBlur={onBlur}
                    className="w-full rounded px-2 py-1.5 text-[11px] outline-none"
                    style={inputStyle}
                >
                    {(trait.options ?? []).map((opt) => (
                        <option key={opt.id} value={opt.id}>{opt.label}</option>
                    ))}
                </select>
            </div>
        );
    }

    if (trait.type === 'textarea') {
        return (
            <div className="flex flex-col gap-1">
                {labelEl}
                <textarea
                    value={value}
                    placeholder={trait.placeholder}
                    rows={4}
                    onChange={(e) => handleChange(e.target.value)}
                    onFocus={onFocus}
                    onBlur={onBlur}
                    className="w-full resize-none rounded px-2 py-1.5 text-[11px] outline-none"
                    style={inputStyle}
                />
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-1">
            {labelEl}
            <input
                type="text"
                value={value}
                placeholder={trait.placeholder}
                onChange={(e) => handleChange(e.target.value)}
                onFocus={onFocus}
                onBlur={onBlur}
                className="w-full rounded px-2 py-1.5 text-[11px] outline-none"
                style={inputStyle}
            />
        </div>
    );
}
