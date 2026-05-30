'use client';

/**
 * Shared visual editor for BC widget configuration values.
 *
 * Used in two places:
 *   - Placement form: edits per-placement overrides on top of a base configJson.
 *   - Config form drawer: edits the base configJson for a WidgetConfig preset.
 *
 * The BC widget schema is a tabs → sections → settings hierarchy. This module
 * flattens that into a simple list of editable fields and renders type-appropriate
 * controls for each one.
 */

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

// ── BC schema types ───────────────────────────────────────────────────────────

export interface SchemaField {
    id: string;
    type: string;
    label: string;
    default?: string;
    typeMeta?: {
        selectOptions?: Array<{ label: string; value: string }>;
        min?: number;
        max?: number;
        step?: number;
    };
}

interface BcSchemaSetting {
    type?: string;
    label?: string;
    id?: string;
    default?: unknown;
    typeMeta?: {
        selectOptions?: Array<{ label: string; value: string }>;
        min?: number;
        max?: number;
        step?: number;
    };
}
interface BcSchemaSection { settings?: BcSchemaSetting[]; }
interface BcSchemaTab { type?: string; label?: string; sections?: BcSchemaSection[]; }

/**
 * Flattens the BC widget schema (tabs → sections → settings) into a simple list
 * of configurable fields for the visual editor. Skips hidden and structural entries.
 *
 * BC schema shape: [ { type: "tab", label, sections: [ { settings: [ { type, label, id, default, typeMeta } ] } ] } ]
 */
export function flattenBcSchema(raw: unknown): SchemaField[] {
    if (!Array.isArray(raw)) return [];
    const fields: SchemaField[] = [];
    for (const tab of raw as BcSchemaTab[]) {
        for (const section of tab.sections ?? []) {
            for (const setting of section.settings ?? []) {
                if (!setting.id || !setting.type || setting.type === 'hidden') continue;
                fields.push({
                    id: setting.id,
                    type: setting.type,
                    label: setting.label ?? setting.id,
                    default: setting.default !== undefined ? String(setting.default) : undefined,
                    typeMeta: setting.typeMeta,
                });
            }
        }
    }
    return fields;
}

// ── Editor component ──────────────────────────────────────────────────────────

interface Props {
    /** Flattened schema fields from flattenBcSchema(). */
    schema: SchemaField[];
    /** Current config values — the full object being edited. */
    values: Record<string, unknown>;
    /**
     * Optional base values to compare against for showing the "overridden" badge.
     * When not provided (standalone editor), the badge is never shown.
     */
    baseValues?: Record<string, unknown>;
    onChange: (values: Record<string, unknown>) => void;
}

/**
 * Renders a visual form for all fields in a widget schema.
 *
 * Supported BC input types and their controls:
 *   text / input / regex-input / product-id / code  → text input
 *   number                                          → number input with optional min/max/step
 *   range                                           → range slider + numeric readout
 *   boolean                                         → toggle switch (true/false)
 *   visibility                                      → toggle switch (show/hide)
 *   select                                          → dropdown using typeMeta.selectOptions
 *   alignment                                       → dropdown with fixed left/center/right options
 *   color                                           → color swatch + hex text input
 *   image-manager / product-image                   → URL text input (BC media picker not available outside Page Builder)
 *   box-model / typography / element-settings       → JSON textarea (complex structured types)
 */
export function WidgetConfigEditor({ schema, values, baseValues, onChange }: Props) {
    if (schema.length === 0) {
        return (
            <p className="text-xs text-muted-foreground">
                This widget has no configurable fields.
            </p>
        );
    }

    const getValue = (field: SchemaField): string => {
        if (field.id in values) return String(values[field.id] ?? '');
        return field.default ?? '';
    };

    const handleChange = (field: SchemaField, raw: string) => {
        const next = { ...values, [field.id]: raw };
        onChange(next);
    };

    const handleComplexChange = (field: SchemaField, raw: string) => {
        try {
            const parsed = JSON.parse(raw);
            onChange({ ...values, [field.id]: parsed });
        } catch {
            // Keep raw string while invalid JSON is being typed — will be caught on save.
            onChange({ ...values, [field.id]: raw });
        }
    };

    const isOverridden = (field: SchemaField): boolean => {
        if (!baseValues) return false;
        const current = String(values[field.id] ?? field.default ?? '');
        const base = String(baseValues[field.id] ?? field.default ?? '');
        return current !== base;
    };

    // BC alignment type has a fixed set of direction options — not defined in typeMeta.
    const ALIGNMENT_OPTIONS = [
        { label: 'Left', value: 'left' },
        { label: 'Center', value: 'center' },
        { label: 'Right', value: 'right' },
    ];

    /** Types too complex for a simple control — render as JSON textarea. */
    const isComplexType = (type: string) =>
        type === 'box-model' || type === 'typography' || type === 'element-settings';

    return (
        <div className="flex flex-col gap-5">
            {schema.map((field) => {
                const val = getValue(field);
                const overridden = isOverridden(field);

                const rawComplexValue = field.id in values
                    ? (typeof values[field.id] === 'string'
                        ? values[field.id] as string
                        : JSON.stringify(values[field.id], null, 2))
                    : (field.default ?? '{}');

                return (
                    <div key={field.id} className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-1.5">
                            <Label className="text-sm">{field.label}</Label>
                            <span className="font-mono text-[10px] text-muted-foreground/60">
                                {field.id}
                            </span>
                            {overridden && (
                                <span className="rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                                    overridden
                                </span>
                            )}
                        </div>

                        {field.type === 'boolean' ? (
                            <div className="flex items-center gap-2">
                                <Switch
                                    checked={val === 'true'}
                                    onCheckedChange={(checked) =>
                                        handleChange(field, checked ? 'true' : 'false')
                                    }
                                />
                                <span className="text-xs text-muted-foreground">
                                    {val === 'true' ? 'On' : 'Off'}
                                </span>
                            </div>
                        ) : field.type === 'visibility' ? (
                            // BC visibility type: fixed show/hide — no typeMeta options.
                            <div className="flex items-center gap-2">
                                <Switch
                                    checked={val !== 'hide'}
                                    onCheckedChange={(checked) =>
                                        handleChange(field, checked ? 'show' : 'hide')
                                    }
                                />
                                <span className="text-xs text-muted-foreground">
                                    {val === 'hide' ? 'Hidden' : 'Visible'}
                                </span>
                            </div>
                        ) : field.type === 'select' ? (
                            <Select value={val} onValueChange={(v) => handleChange(field, v)}>
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {(field.typeMeta?.selectOptions ?? []).map((opt) => (
                                        <SelectItem key={opt.value} value={opt.value}>
                                            {opt.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        ) : field.type === 'alignment' ? (
                            // BC alignment type: fixed left/center/right — not in typeMeta.
                            <Select value={val} onValueChange={(v) => handleChange(field, v)}>
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {ALIGNMENT_OPTIONS.map((opt) => (
                                        <SelectItem key={opt.value} value={opt.value}>
                                            {opt.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        ) : field.type === 'color' ? (
                            <div className="flex items-center gap-2">
                                <input
                                    type="color"
                                    value={val || '#000000'}
                                    onChange={(e) => handleChange(field, e.target.value)}
                                    className="h-9 w-14 cursor-pointer rounded border border-input bg-background p-1"
                                />
                                <Input
                                    value={val}
                                    onChange={(e) => handleChange(field, e.target.value)}
                                    placeholder="#000000"
                                    className="font-mono text-xs"
                                />
                            </div>
                        ) : field.type === 'range' ? (
                            <div className="flex items-center gap-3">
                                <input
                                    type="range"
                                    min={field.typeMeta?.min ?? 0}
                                    max={field.typeMeta?.max ?? 100}
                                    step={field.typeMeta?.step ?? 1}
                                    value={val || String(field.typeMeta?.min ?? 0)}
                                    onChange={(e) => handleChange(field, e.target.value)}
                                    className="flex-1"
                                />
                                <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">
                                    {val}
                                </span>
                            </div>
                        ) : field.type === 'number' ? (
                            <Input
                                type="number"
                                min={field.typeMeta?.min}
                                max={field.typeMeta?.max}
                                step={field.typeMeta?.step}
                                value={val}
                                onChange={(e) => handleChange(field, e.target.value)}
                                className="w-36"
                            />
                        ) : isComplexType(field.type) ? (
                            // box-model, typography, element-settings — structured objects.
                            // Page Builder handles these visually; we fall back to JSON.
                            <Textarea
                                value={rawComplexValue}
                                onChange={(e) => handleComplexChange(field, e.target.value)}
                                rows={4}
                                className="font-mono text-xs"
                                placeholder="{}"
                            />
                        ) : (
                            // text, input, regex-input, image-manager, product-image, product-id, code, etc.
                            <Input
                                value={val}
                                onChange={(e) => handleChange(field, e.target.value)}
                                placeholder={field.default ?? ''}
                            />
                        )}
                    </div>
                );
            })}
        </div>
    );
}
