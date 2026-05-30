/**
 * @module client/components/editor/style-presets
 * Built-in style presets for Canvas.
 *
 * Presets intentionally create generated `ap-c-*` classes instead of writing
 * inline styles. That keeps presets compatible with the Webflow-style class
 * workflow and lets merchants adjust the resulting class globally afterwards.
 */
import type { Component, Editor as GrapesEditor } from 'grapesjs';
import {
    addCanvasClass,
    createCanvasClassDefinition,
    getCanvasClasses,
} from './class-system';

export interface StylePreset {
    id: string;
    label: string;
    description: string;
    styles: Record<string, string>;
}

export interface ComponentStylePreset {
    id: string;
    label: string;
    componentType: string;
    styles: Record<string, string>;
    createdAt: string;
}

const COMPONENT_PRESET_META_KEY = '__canvasComponentStylePresets';

export const STYLE_PRESETS: StylePreset[] = [
    {
        id: 'primary-button',
        label: 'Primary Button',
        description: 'Solid call-to-action with token color.',
        styles: {
            'display': 'inline-flex',
            'align-items': 'center',
            'justify-content': 'center',
            'gap': '8px',
            'background-color': 'var(--ap-color-primary)',
            'color': '#ffffff',
            'padding': '12px 22px',
            'border-radius': 'var(--ap-radius)',
            'font-weight': '700',
            'text-decoration': 'none',
            'border': '1px solid var(--ap-color-primary)',
        },
    },
    {
        id: 'secondary-button',
        label: 'Secondary Button',
        description: 'Outlined action using token color.',
        styles: {
            'display': 'inline-flex',
            'align-items': 'center',
            'justify-content': 'center',
            'background-color': 'transparent',
            'color': 'var(--ap-color-primary)',
            'padding': '11px 21px',
            'border-radius': 'var(--ap-radius)',
            'font-weight': '700',
            'text-decoration': 'none',
            'border': '1px solid var(--ap-color-primary)',
        },
    },
    {
        id: 'soft-section',
        label: 'Soft Section',
        description: 'Padded background band for page sections.',
        styles: {
            'background-color': 'color-mix(in srgb, var(--ap-color-primary) 8%, var(--ap-color-background))',
            'color': 'var(--ap-color-text)',
            'padding': 'var(--ap-section-padding) 24px',
            'border-radius': 'calc(var(--ap-radius) * 1.5)',
        },
    },
    {
        id: 'product-card',
        label: 'Product Card',
        description: 'Clean commerce card surface.',
        styles: {
            'background-color': 'var(--ap-color-background)',
            'border': '1px solid color-mix(in srgb, var(--ap-color-text) 12%, transparent)',
            'border-radius': 'calc(var(--ap-radius) * 1.25)',
            'box-shadow': '0 12px 30px rgba(15, 23, 42, 0.08)',
            'overflow': 'hidden',
        },
    },
    {
        id: 'editorial-heading',
        label: 'Editorial Heading',
        description: 'Large display heading with token font.',
        styles: {
            'font-family': 'var(--ap-font-heading)',
            'font-size': 'clamp(2rem, 4vw, 4rem)',
            'line-height': '1.05',
            'font-weight': '800',
            'color': 'var(--ap-color-text)',
            'letter-spacing': '0',
        },
    },
    {
        id: 'promo-badge',
        label: 'Promo Badge',
        description: 'Compact label for sales and highlights.',
        styles: {
            'display': 'inline-flex',
            'align-items': 'center',
            'background-color': 'var(--ap-color-accent)',
            'color': '#111827',
            'padding': '6px 10px',
            'border-radius': '999px',
            'font-size': '0.75rem',
            'font-weight': '800',
            'text-transform': 'uppercase',
        },
    },
];

/** Reads merchant-saved component style presets from editor metadata. */
export function getComponentStylePresets(editor: GrapesEditor): ComponentStylePreset[] {
    const model = editor.getModel() as unknown as {
        get(key: string): ComponentStylePreset[] | undefined;
    };
    return model.get(COMPONENT_PRESET_META_KEY) ?? [];
}

/** Replaces merchant-saved component style presets with normalized records. */
export function setComponentStylePresets(
    editor: GrapesEditor,
    presets: ComponentStylePreset[],
): void {
    const unique = new Map<string, ComponentStylePreset>();
    for (const preset of presets) {
        if (!preset.id || !preset.label || !preset.componentType || Object.keys(preset.styles).length === 0) {
            continue;
        }
        unique.set(preset.id, preset);
    }

    const model = editor.getModel() as unknown as {
        set(key: string, value: ComponentStylePreset[]): void;
    };
    model.set(COMPONENT_PRESET_META_KEY, [...unique.values()]);
}

/** Returns a stable component type key for scoping merchant-saved style presets. */
export function getComponentPresetType(component: Component): string {
    const type = String(component.get('type') ?? '');
    if (type) return type;
    return String(component.get('tagName') ?? 'component').toLowerCase();
}

/** Captures the selected component's current inline style as a reusable preset. */
export function saveComponentStylePreset(
    editor: GrapesEditor,
    component: Component,
    label: string,
): ComponentStylePreset | null {
    const styles = normalizeStyles(component.getStyle() as Record<string, unknown>);
    if (Object.keys(styles).length === 0) return null;

    const preset: ComponentStylePreset = {
        id: `ap-preset-${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`,
        label: label.trim(),
        componentType: getComponentPresetType(component),
        styles,
        createdAt: new Date().toISOString(),
    };
    setComponentStylePresets(editor, [...getComponentStylePresets(editor), preset]);
    return preset;
}

/** Deletes one merchant-saved component style preset. */
export function deleteComponentStylePreset(editor: GrapesEditor, presetId: string): void {
    setComponentStylePresets(
        editor,
        getComponentStylePresets(editor).filter((preset) => preset.id !== presetId),
    );
}

/** Adds a numeric suffix when a preset label already exists in class metadata. */
function uniquePresetLabel(editor: GrapesEditor, label: string): string {
    const existing = new Set(getCanvasClasses(editor).map((classDef) => classDef.label));
    if (!existing.has(label)) return label;

    let index = 2;
    while (existing.has(`${label} ${index}`)) index += 1;
    return `${label} ${index}`;
}

/** Creates a class from a preset, applies it, and targets it for further styling. */
export function applyStylePreset(
    editor: GrapesEditor,
    component: Component,
    presetId: string,
): string | null {
    const preset = STYLE_PRESETS.find((item) => item.id === presetId);
    if (!preset) return null;

    const classDef = createCanvasClassDefinition(uniquePresetLabel(editor, preset.label));
    addCanvasClass(editor, classDef);
    component.addClass(classDef.id);
    editor.Css.setClassRule(classDef.id, preset.styles);
    editor.StyleManager.select(`.${classDef.id}`, { component });
    return classDef.id;
}

/** Applies a merchant-saved component preset as a generated reusable class. */
export function applyComponentStylePreset(
    editor: GrapesEditor,
    component: Component,
    preset: ComponentStylePreset,
): string | null {
    if (preset.componentType !== getComponentPresetType(component)) return null;
    const classDef = createCanvasClassDefinition(uniquePresetLabel(editor, preset.label));
    addCanvasClass(editor, classDef);
    component.addClass(classDef.id);
    editor.Css.setClassRule(classDef.id, preset.styles);
    editor.StyleManager.select(`.${classDef.id}`, { component });
    return classDef.id;
}

function normalizeStyles(styles: Record<string, unknown>): Record<string, string> {
    return Object.fromEntries(
        Object.entries(styles)
            .map(([key, value]) => [key, String(value).trim()] as const)
            .filter(([key, value]) => key.trim() && value),
    );
}
