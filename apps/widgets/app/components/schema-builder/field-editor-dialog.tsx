'use client';

import { useState } from 'react';
import {
    ArrowDown, ArrowUp, Braces, GripVertical, ImageIcon, ListChecks, Palette,
    Pencil, Plus, Trash2, Type,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
    Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import {
    FIELD_TYPES,
    DEFAULT_VALUES,
    type BuilderField,
    type BuilderElementControls,
    type FieldType,
    type JsonValue,
    type SelectOption,
} from './types';
import { uid } from './utils';

interface Props {
    field: BuilderField | null;
    availableFields?: BuilderField[];
    open: boolean;
    onClose: () => void;
    onSave: (field: BuilderField) => void;
}

const ALIGNMENT_OPTIONS = ['left', 'center', 'right'] as const;
const VERTICAL_ALIGNMENT_OPTIONS = ['top', 'middle', 'bottom'] as const;
const STRING_DEFAULT_TYPES = new Set<FieldType>(['code', 'input', 'regexInput', 'select', 'text', 'typography', 'visibility']);
const JSON_DEFAULT_TYPES = new Set<FieldType>(['boxModel', 'imageManager', 'productId', 'productImage']);
const CONDITIONAL_OPERATORS = ['IN', 'NOT_IN', 'eq', 'not_eq'] as const;
const VISIBILITY_OPTIONS = ['show', 'hide'] as const;
const CODE_LANGUAGE_OPTIONS = ['html', 'css', 'javascript', 'json'] as const;
const TYPE_META_VISUAL_KEYS = new Set([
    'conditionalSettings',
    'controls',
    'display',
    'language',
    'max',
    'maxLength',
    'min',
    'parseType',
    'placeholder',
    'rangeValues',
    'reference',
    'regExPatterns',
    'selectOptions',
]);

const stringifyJson = (value: unknown) => JSON.stringify(value ?? null, null, 2);

const parseJsonValue = (value: string): JsonValue | undefined => {
    if (!value.trim()) return undefined;
    return JSON.parse(value) as JsonValue;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const asString = (value: unknown) => typeof value === 'string' ? value : '';
const asNumberString = (value: unknown) => typeof value === 'number' ? String(value) : '';
const CHILD_FIELD_GROUPS: Array<{ label: string; icon: typeof Type; types: FieldType[] }> = [
    { label: 'Content', icon: Type, types: ['input', 'text', 'code', 'imageManager'] },
    { label: 'Choice', icon: ListChecks, types: ['select', 'boolean', 'visibility'] },
    { label: 'Style', icon: Palette, types: ['color', 'range', 'number', 'alignment', 'boxModel', 'typography'] },
    { label: 'Product', icon: ImageIcon, types: ['productId', 'productImage'] },
    { label: 'Advanced', icon: Braces, types: ['regexInput'] },
];

const visualTypeMeta = (typeMeta: BuilderField['typeMeta'] | undefined) => {
    const known: BuilderField['typeMeta'] = {};
    const extra: BuilderField['typeMeta'] = {};

    for (const [key, value] of Object.entries(typeMeta ?? {})) {
        if (TYPE_META_VISUAL_KEYS.has(key)) known[key] = value;
        else extra[key] = value;
    }

    return { known, extra: Object.keys(extra).length > 0 ? extra : undefined };
};

const getConditionalValueKind = (field?: BuilderField | null): 'boolean' | 'number' | 'select' | 'text' => {
    if (!field) return 'text';
    if (field.type === 'boolean') return 'boolean';
    if (field.type === 'number' || field.type === 'range') return 'number';
    if (field.type === 'select' || field.type === 'visibility') return 'select';
    return 'text';
};

const conditionalValueToDraft = (value: JsonValue | undefined) => {
    if (Array.isArray(value)) return JSON.stringify(value);
    if (typeof value === 'boolean') return value ? 'true' : 'false';
    if (typeof value === 'number') return String(value);
    if (typeof value === 'string') return value;
    return '';
};

const isSelectOptionArray = (value: unknown): value is SelectOption[] =>
    Array.isArray(value)
    && value.every(option => isRecord(option) && typeof option.label === 'string' && typeof option.value === 'string');

const fieldTypeLabel = (type: FieldType) => FIELD_TYPES.find(fieldType => fieldType.type === type)?.label ?? type;

const defaultSummary = (value: BuilderField['default']) => {
    if (value === undefined || value === null || value === '') return null;
    if (typeof value === 'string') return value.length > 28 ? `${value.slice(0, 28)}...` : value;
    if (typeof value === 'boolean') return value ? 'true' : 'false';
    if (typeof value === 'number') return String(value);
    return 'JSON';
};

const conditionalSummary = (field: BuilderField) => {
    const key = asString(field.conditional?.key) || asString(field.conditional?.field);
    const operator = asString(field.conditional?.operator);
    if (!key || !operator) return null;
    const value = field.conditional?.value;
    const valueText = Array.isArray(value) ? value.join(', ') : String(value ?? '');
    return `${key} ${operator} ${valueText}`.trim();
};

const getDefaultTypeMeta = (type: FieldType): BuilderField['typeMeta'] | undefined => {
    if (type === 'alignment') return { display: 'both' };
    if (type === 'code') return { language: 'html', placeholder: 'Insert code here' };
    if (type === 'number') return { parseType: 'integer' };
    if (type === 'productId') return { placeholder: 'Search by name or SKU' };
    if (type === 'productImage') return { reference: 'productId' };
    if (type === 'range') return { rangeValues: { min: 0, max: 100, step: 1, unit: 'px' } };
    return undefined;
};

// ── Inner form — remounted via key so useState initializers fire fresh ─────────

function FieldForm({
    field,
    availableFields,
    isNew,
    onClose,
    onSave,
}: {
    field: BuilderField | null;
    availableFields: BuilderField[];
    isNew: boolean;
    onClose: () => void;
    onSave: (f: BuilderField) => void;
}) {
    const resolveDefaults = (f: BuilderField | null) => {
        const t = f?.type ?? 'text';
        const d = f?.default;
        const typeMeta = f?.typeMeta ?? getDefaultTypeMeta(t);
        const { known: knownTypeMeta, extra: extraTypeMeta } = visualTypeMeta(typeMeta);
        const alignmentDefault = isRecord(d) ? d : DEFAULT_VALUES.alignment;
        const rangeValues = isRecord(knownTypeMeta?.rangeValues) ? knownTypeMeta.rangeValues : undefined;
        const conditionalField = asString(f?.conditional?.key) || asString(f?.conditional?.field);
        const conditionalOperator = CONDITIONAL_OPERATORS.includes(f?.conditional?.operator as typeof CONDITIONAL_OPERATORS[number])
            ? f?.conditional?.operator as typeof CONDITIONAL_OPERATORS[number]
            : 'IN';
        const controls = f?.elementControls;
        return {
            type: t as FieldType,
            fieldId: f?.id ?? '',
            label: f?.label ?? '',
            defaultStr: (STRING_DEFAULT_TYPES.has(t) || t === 'color')
                ? String(d ?? DEFAULT_VALUES[t] ?? '') : '',
            defaultNum: (t === 'number' || t === 'range') ? Number(d ?? DEFAULT_VALUES[t]) : 0,
            defaultBool: t === 'boolean' ? Boolean(d ?? DEFAULT_VALUES[t]) : false,
            defaultHorizontal: t === 'alignment' && isRecord(alignmentDefault)
                ? String(alignmentDefault.horizontal ?? 'center') as typeof ALIGNMENT_OPTIONS[number]
                : 'center' as const,
            defaultVertical: t === 'alignment' && isRecord(alignmentDefault)
                ? String(alignmentDefault.vertical ?? 'middle') as typeof VERTICAL_ALIGNMENT_OPTIONS[number]
                : 'middle' as const,
            defaultJson: JSON_DEFAULT_TYPES.has(t) ? stringifyJson(d ?? DEFAULT_VALUES[t]) : '',
            extraTypeMeta,
            hasConditional: Boolean(f?.conditional && Object.keys(f.conditional).length > 0),
            conditionalField,
            conditionalOperator,
            conditionalValue: conditionalValueToDraft(f?.conditional?.value),
            extraConditional: f?.conditional && Object.keys(f.conditional).some(key => !['field', 'key', 'operator', 'value'].includes(key))
                ? Object.fromEntries(Object.entries(f.conditional).filter(([key]) => !['field', 'key', 'operator', 'value'].includes(key))) as BuilderField['conditional']
                : undefined,
            min: String(rangeValues?.min ?? knownTypeMeta?.min ?? ''),
            max: String(rangeValues?.max ?? knownTypeMeta?.max ?? ''),
            step: String(rangeValues?.step ?? knownTypeMeta?.step ?? '1'),
            unit: String(rangeValues?.unit ?? 'px'),
            alignmentDisplay: String(knownTypeMeta?.display ?? 'both'),
            selectOptions: isSelectOptionArray(knownTypeMeta?.selectOptions) ? [...knownTypeMeta.selectOptions] : [] as SelectOption[],
            codeLanguage: asString(knownTypeMeta?.language) || 'html',
            placeholder: asString(knownTypeMeta?.placeholder),
            productImageReference: asString(knownTypeMeta?.reference) || 'productId',
            parseType: asString(knownTypeMeta?.parseType) || 'integer',
            maxLength: asNumberString(knownTypeMeta?.maxLength),
            elementVisibilityEnabled: Boolean(controls?.visibility),
            elementVisibilityDefault: VISIBILITY_OPTIONS.includes(controls?.visibility?.default as typeof VISIBILITY_OPTIONS[number])
                ? controls?.visibility?.default as typeof VISIBILITY_OPTIONS[number]
                : 'show',
            elementVisibilityExtra: controls?.visibility?.extra,
            elementAdvancedEnabled: Boolean(controls?.advanced),
            elementAdvancedLabel: controls?.advanced?.label ?? '',
            elementAdvancedSettings: controls?.advanced?.settings ?? [],
            elementAdvancedExtra: controls?.advanced?.extra,
            elementControlsExtra: controls?.extra,
        };
    };

    const init = resolveDefaults(field);

    const [type, setType] = useState<FieldType>(init.type);
    const [fieldId, setFieldId] = useState(init.fieldId);
    const [label, setLabel] = useState(init.label);
    const [defaultStr, setDefaultStr] = useState(init.defaultStr);
    const [defaultNum, setDefaultNum] = useState(init.defaultNum);
    const [defaultBool, setDefaultBool] = useState(init.defaultBool);
    const [defaultHorizontal, setDefaultHorizontal] = useState<typeof ALIGNMENT_OPTIONS[number]>(init.defaultHorizontal);
    const [defaultVertical, setDefaultVertical] = useState<typeof VERTICAL_ALIGNMENT_OPTIONS[number]>(init.defaultVertical);
    const [defaultJson, setDefaultJson] = useState(init.defaultJson);
    const [extraTypeMeta, setExtraTypeMeta] = useState(init.extraTypeMeta);
    const [hasConditional, setHasConditional] = useState(init.hasConditional);
    const [conditionalField, setConditionalField] = useState(init.conditionalField);
    const [conditionalOperator, setConditionalOperator] = useState<typeof CONDITIONAL_OPERATORS[number]>(init.conditionalOperator);
    const [conditionalValue, setConditionalValue] = useState(init.conditionalValue);
    const [extraConditional] = useState(init.extraConditional);
    const [jsonError, setJsonError] = useState('');
    const [min, setMin] = useState(init.min);
    const [max, setMax] = useState(init.max);
    const [step, setStep] = useState(init.step);
    const [unit, setUnit] = useState(init.unit);
    const [alignmentDisplay, setAlignmentDisplay] = useState(init.alignmentDisplay);
    const [selectOptions, setSelectOptions] = useState<SelectOption[]>(init.selectOptions);
    const [codeLanguage, setCodeLanguage] = useState(init.codeLanguage);
    const [placeholder, setPlaceholder] = useState(init.placeholder);
    const [productImageReference, setProductImageReference] = useState(init.productImageReference);
    const [parseType, setParseType] = useState(init.parseType);
    const [maxLength, setMaxLength] = useState(init.maxLength);
    const [elementVisibilityEnabled, setElementVisibilityEnabled] = useState(init.elementVisibilityEnabled);
    const [elementVisibilityDefault, setElementVisibilityDefault] = useState<typeof VISIBILITY_OPTIONS[number]>(init.elementVisibilityDefault);
    const [elementVisibilityExtra] = useState(init.elementVisibilityExtra);
    const [elementAdvancedEnabled, setElementAdvancedEnabled] = useState(init.elementAdvancedEnabled);
    const [elementAdvancedLabel, setElementAdvancedLabel] = useState(init.elementAdvancedLabel);
    const [elementAdvancedSettings, setElementAdvancedSettings] = useState<BuilderField[]>(init.elementAdvancedSettings);
    const [elementAdvancedExtra] = useState(init.elementAdvancedExtra);
    const [elementControlsExtra] = useState(init.elementControlsExtra);
    const [editingChildField, setEditingChildField] = useState<BuilderField | null>(null);
    const [childFieldDialogOpen, setChildFieldDialogOpen] = useState(false);

    const handleLabelChange = (v: string) => {
        setLabel(v);
        if (isNew) setFieldId(v.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
    };

    const handleTypeChange = (t: FieldType) => {
        setType(t);
        const d = DEFAULT_VALUES[t];
        setDefaultStr((STRING_DEFAULT_TYPES.has(t) || t === 'color') ? String(d ?? '') : '');
        setDefaultNum((t === 'number' || t === 'range') ? Number(d ?? 0) : 0);
        setDefaultBool(t === 'boolean' ? Boolean(d) : false);
        setDefaultHorizontal('center');
        setDefaultVertical('middle');
        setDefaultJson(JSON_DEFAULT_TYPES.has(t) ? stringifyJson(d) : '');
        const meta = getDefaultTypeMeta(t);
        setExtraTypeMeta(visualTypeMeta(meta).extra);
        setHasConditional(false);
        setConditionalField('');
        setConditionalOperator('IN');
        setConditionalValue('');
        setJsonError('');
        setMin(t === 'range' ? '0' : '');
        setMax(t === 'range' ? '100' : '');
        setStep('1');
        setUnit('px');
        setAlignmentDisplay('both');
        setSelectOptions([]);
        setCodeLanguage(t === 'code' ? 'html' : 'html');
        setPlaceholder('');
        setProductImageReference('productId');
        setParseType('integer');
        setMaxLength('');
        setElementVisibilityEnabled(false);
        setElementVisibilityDefault('show');
        setElementAdvancedEnabled(false);
        setElementAdvancedLabel('');
        setElementAdvancedSettings([]);
    };

    const getDefault = (): BuilderField['default'] => {
        if (type === 'boolean') return defaultBool;
        if (type === 'number' || type === 'range') return defaultNum;
        if (type === 'alignment') return { horizontal: defaultHorizontal, vertical: defaultVertical };
        if (JSON_DEFAULT_TYPES.has(type)) return parseJsonValue(defaultJson) ?? null;
        return defaultStr || null;
    };

    const buildTypeMeta = (): BuilderField['typeMeta'] | undefined => {
        const meta: BuilderField['typeMeta'] = { ...(extraTypeMeta ?? {}) };
        if (type === 'alignment' && alignmentDisplay) meta.display = alignmentDisplay;
        if (type === 'code') {
            meta.language = codeLanguage;
            if (placeholder.trim()) meta.placeholder = placeholder.trim();
        }
        if ((type === 'input' || type === 'text' || type === 'regexInput' || type === 'productId') && placeholder.trim()) {
            meta.placeholder = placeholder.trim();
        }
        if ((type === 'text' || type === 'input' || type === 'regexInput') && maxLength !== '') {
            meta.maxLength = Number(maxLength);
        }
        if (type === 'number' && min !== '') meta.min = Number(min);
        if (type === 'number' && max !== '') meta.max = Number(max);
        if (type === 'number' && parseType) meta.parseType = parseType;
        if (type === 'range') {
            meta.rangeValues = {
                min: min !== '' ? Number(min) : 0,
                max: max !== '' ? Number(max) : 100,
                step: step !== '' ? Number(step) : 1,
                unit: unit || 'px',
            };
        }
        if (type === 'select') meta.selectOptions = selectOptions;
        if (type === 'productImage' && productImageReference.trim()) meta.reference = productImageReference.trim();
        return Object.keys(meta).length > 0 ? meta : undefined;
    };

    const buildElementControls = (): BuilderElementControls | undefined => {
        if (type !== 'element') return undefined;
        const controls: BuilderElementControls = { ...(elementControlsExtra ? { extra: elementControlsExtra } : {}) };
        if (elementVisibilityEnabled) {
            controls.visibility = {
                ...(elementVisibilityExtra ? { extra: elementVisibilityExtra } : {}),
                default: elementVisibilityDefault,
            };
        }
        if (elementAdvancedEnabled) {
            controls.advanced = {
                ...(elementAdvancedLabel.trim() ? { label: elementAdvancedLabel.trim() } : {}),
                ...(elementAdvancedExtra ? { extra: elementAdvancedExtra } : {}),
                settings: elementAdvancedSettings,
            };
        }
        return Object.keys(controls).length > 0 ? controls : undefined;
    };

    const buildConditional = (): BuilderField['conditional'] | undefined => {
        if (!hasConditional) return undefined;
        if (!conditionalField.trim()) return undefined;
        const selected = availableFields.find(candidate => candidate.id === conditionalField);
        const valueKind = getConditionalValueKind(selected);
        const conditional: BuilderField['conditional'] = { ...(extraConditional ?? {}) };
        conditional.key = conditionalField.trim();
        conditional.operator = conditionalOperator;
        if (conditionalOperator === 'IN' || conditionalOperator === 'NOT_IN') {
            const trimmedValue = conditionalValue.trim();
            if (trimmedValue.startsWith('[')) {
                conditional.value = parseJsonValue(trimmedValue) ?? [];
            } else if (valueKind === 'boolean') {
                conditional.value = [(conditionalValue || 'true') === 'true'];
            } else if (valueKind === 'number') {
                conditional.value = [Number(conditionalValue || 0)];
            } else {
                conditional.value = [conditionalValue];
            }
        } else if (valueKind === 'boolean') conditional.value = (conditionalValue || 'true') === 'true';
        else if (valueKind === 'number') conditional.value = Number(conditionalValue || 0);
        else conditional.value = conditionalValue;
        return conditional;
    };

    const handleSave = () => {
        if (!fieldId.trim() || !label.trim()) return;
        try {
            if (JSON_DEFAULT_TYPES.has(type)) parseJsonValue(defaultJson);
            buildTypeMeta();
            buildConditional();
        } catch {
            setJsonError('Default value must be valid JSON.');
            return;
        }
        onSave({
            _id: field?._id && !isNew ? field._id : uid(),
            type,
            id: fieldId.trim(),
            label: label.trim(),
            default: getDefault(),
            typeMeta: buildTypeMeta(),
            conditional: buildConditional(),
            elementControls: buildElementControls(),
        });
        onClose();
    };

    const addOption = () => setSelectOptions(o => [...o, { label: '', value: '' }]);
    const updateOption = (i: number, key: 'label' | 'value', v: string) =>
        setSelectOptions(o => o.map((opt, idx) => idx === i ? { ...opt, [key]: v } : opt));
    const removeOption = (i: number) => setSelectOptions(o => o.filter((_, idx) => idx !== i));
    const conditionFieldOptions = availableFields.filter(candidate => candidate.id && candidate.id !== fieldId);
    const selectedConditionalField = conditionFieldOptions.find(candidate => candidate.id === conditionalField);
    const conditionalValueKind = getConditionalValueKind(selectedConditionalField);
    const productReferenceOptions = availableFields.filter(candidate => candidate.type === 'productId' && candidate.id !== fieldId);
    const childAvailableFields = [...availableFields, ...elementAdvancedSettings].filter(candidate => candidate.id && candidate._id !== editingChildField?._id);
    const addChildField = (childType: FieldType) => {
        setEditingChildField({ _id: '__new__child', type: childType, id: '', label: '', default: DEFAULT_VALUES[childType] });
        setChildFieldDialogOpen(true);
    };
    const saveChildField = (child: BuilderField) => {
        setElementAdvancedSettings(prev => {
            const exists = prev.some(candidate => candidate._id === child._id);
            return exists
                ? prev.map(candidate => candidate._id === child._id ? child : candidate)
                : [...prev, child];
        });
        setChildFieldDialogOpen(false);
    };
    const moveChildField = (childId: string, direction: -1 | 1) => {
        setElementAdvancedSettings(prev => {
            const index = prev.findIndex(child => child._id === childId);
            const nextIndex = index + direction;
            if (index < 0 || nextIndex < 0 || nextIndex >= prev.length) return prev;
            const next = [...prev];
            const [child] = next.splice(index, 1);
            next.splice(nextIndex, 0, child);
            return next;
        });
    };

    return (
        <div className="flex flex-col gap-4">
            {/* Type selector — only for new fields */}
            {isNew && (
                <div className="grid gap-1.5">
                    <Label>Type</Label>
                    <Select value={type} onValueChange={(v) => handleTypeChange(v as FieldType)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                            {FIELD_TYPES.map(t => (
                                <SelectItem key={t.type} value={t.type}>{t.label}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
            )}

            <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                    <Label htmlFor="fe-label">Label</Label>
                    <Input id="fe-label" value={label} onChange={(e) => handleLabelChange(e.target.value)} placeholder="My field" />
                </div>
                <div className="grid gap-1.5">
                    <Label htmlFor="fe-id">
                        ID{' '}
                        <span className="font-mono text-muted-foreground text-xs">
                            {`{{${fieldId || 'my_field'}}}`}
                        </span>
                    </Label>
                    <Input id="fe-id" value={fieldId} onChange={(e) => setFieldId(e.target.value)} placeholder="my_field" className="font-mono text-sm" />
                </div>
            </div>

            {/* Default value — type-specific */}
            {(type === 'text' || type === 'input' || type === 'regexInput' || type === 'typography' || type === 'visibility') && (
                <div className="grid gap-1.5">
                    <Label>Default</Label>
                    <Input value={defaultStr} onChange={(e) => setDefaultStr(e.target.value)} placeholder="Default text" />
                </div>
            )}

            {type === 'code' && (
                <div className="grid gap-1.5">
                    <Label>Default code</Label>
                    <Textarea value={defaultStr} onChange={(e) => setDefaultStr(e.target.value)} rows={4} className="font-mono text-xs" />
                </div>
            )}

            {JSON_DEFAULT_TYPES.has(type) && (
                <div className="grid gap-1.5">
                    <Label>Default JSON</Label>
                    <Textarea value={defaultJson} onChange={(e) => { setDefaultJson(e.target.value); setJsonError(''); }} rows={5} className="font-mono text-xs" />
                </div>
            )}

            {type === 'number' && (
                <div className="grid grid-cols-3 gap-3">
                    <div className="grid gap-1.5"><Label>Default</Label><Input type="number" value={defaultNum} onChange={(e) => setDefaultNum(Number(e.target.value))} /></div>
                    <div className="grid gap-1.5"><Label>Min</Label><Input type="number" value={min} onChange={(e) => setMin(e.target.value)} placeholder="—" /></div>
                    <div className="grid gap-1.5"><Label>Max</Label><Input type="number" value={max} onChange={(e) => setMax(e.target.value)} placeholder="—" /></div>
                </div>
            )}

            {type === 'boolean' && (
                <div className="grid gap-1.5">
                    <Label>Default</Label>
                    <div className="flex gap-2">
                        {([true, false] as const).map(v => (
                            <button key={String(v)} type="button" onClick={() => setDefaultBool(v)}
                                className={cn('rounded border px-3 py-1 text-xs font-medium transition-colors',
                                    defaultBool === v ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground')}>
                                {v ? 'True' : 'False'}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {type === 'color' && (
                <div className="grid gap-1.5">
                    <Label>Default color</Label>
                    <div className="flex items-center gap-2">
                        <input type="color" value={defaultStr || '#000000'} onChange={(e) => setDefaultStr(e.target.value)}
                            className="size-9 cursor-pointer rounded border border-border bg-transparent p-0.5" />
                        <Input value={defaultStr} onChange={(e) => setDefaultStr(e.target.value)}
                            placeholder="#000000" className="font-mono text-sm w-32" />
                    </div>
                </div>
            )}

            {type === 'select' && (
                <div className="grid gap-2">
                    <Label>Default value</Label>
                    <Input value={defaultStr} onChange={(e) => setDefaultStr(e.target.value)} placeholder="option_value" className="font-mono text-sm" />
                    <div className="flex items-center justify-between mt-1">
                        <Label>Options</Label>
                        <Button type="button" variant="ghost" size="sm" onClick={addOption}>
                            <Plus className="size-3.5" /> Add option
                        </Button>
                    </div>
                    <div className="flex flex-col gap-1.5 max-h-36 overflow-y-auto">
                        {selectOptions.map((opt, i) => (
                            <div key={i} className="flex items-center gap-2">
                                <Input value={opt.label} onChange={(e) => updateOption(i, 'label', e.target.value)} placeholder="Label" className="h-7 text-xs" />
                                <Input value={opt.value} onChange={(e) => updateOption(i, 'value', e.target.value)} placeholder="value" className="h-7 font-mono text-xs" />
                                <button type="button" onClick={() => removeOption(i)} className="shrink-0 text-muted-foreground hover:text-destructive">
                                    <Trash2 className="size-3.5" />
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {type === 'range' && (
                <div className="grid grid-cols-5 gap-3">
                    <div className="grid gap-1.5"><Label>Default</Label><Input type="number" value={defaultNum} onChange={(e) => setDefaultNum(Number(e.target.value))} /></div>
                    <div className="grid gap-1.5"><Label>Min</Label><Input type="number" value={min} onChange={(e) => setMin(e.target.value)} placeholder="0" /></div>
                    <div className="grid gap-1.5"><Label>Max</Label><Input type="number" value={max} onChange={(e) => setMax(e.target.value)} placeholder="100" /></div>
                    <div className="grid gap-1.5"><Label>Step</Label><Input type="number" value={step} onChange={(e) => setStep(e.target.value)} placeholder="1" /></div>
                    <div className="grid gap-1.5"><Label>Unit</Label><Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="px" /></div>
                </div>
            )}

            {type === 'alignment' && (
                <div className="grid gap-3">
                    <div className="grid gap-1.5">
                        <Label>Horizontal</Label>
                        <div className="flex gap-2">
                            {ALIGNMENT_OPTIONS.map(v => (
                                <button key={v} type="button" onClick={() => setDefaultHorizontal(v)}
                                    className={cn('rounded border px-3 py-1 text-xs font-medium capitalize transition-colors',
                                        defaultHorizontal === v ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground')}>
                                    {v}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="grid gap-1.5">
                        <Label>Vertical</Label>
                        <div className="flex gap-2">
                            {VERTICAL_ALIGNMENT_OPTIONS.map(v => (
                                <button key={v} type="button" onClick={() => setDefaultVertical(v)}
                                    className={cn('rounded border px-3 py-1 text-xs font-medium capitalize transition-colors',
                                        defaultVertical === v ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground')}>
                                    {v}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="grid gap-1.5">
                        <Label>Display</Label>
                        <Select value={alignmentDisplay} onValueChange={setAlignmentDisplay}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="both">Both</SelectItem>
                                <SelectItem value="horizontal">Horizontal</SelectItem>
                                <SelectItem value="vertical">Vertical</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </div>
            )}

            {(type === 'code' || type === 'input' || type === 'text' || type === 'regexInput' || type === 'productId') && (
                <div className="grid gap-3 rounded-md border border-border p-3">
                    <p className="text-xs font-medium">Display metadata</p>
                    {type === 'code' && (
                        <div className="grid gap-1.5">
                            <Label>Language</Label>
                            <Select value={codeLanguage} onValueChange={setCodeLanguage}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    {CODE_LANGUAGE_OPTIONS.map(language => (
                                        <SelectItem key={language} value={language}>{language}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}
                    <div className="grid gap-1.5">
                        <Label>Placeholder</Label>
                        <Input value={placeholder} onChange={(e) => setPlaceholder(e.target.value)} placeholder={type === 'productId' ? 'Search by name or SKU' : 'Displayed before a value is entered'} />
                    </div>
                    {(type === 'text' || type === 'input' || type === 'regexInput') && (
                        <div className="grid gap-1.5">
                            <Label>Max length</Label>
                            <Input type="number" value={maxLength} onChange={(e) => setMaxLength(e.target.value)} placeholder="No limit" />
                        </div>
                    )}
                </div>
            )}

            {type === 'number' && (
                <div className="grid gap-1.5">
                    <Label>Parse type</Label>
                    <Select value={parseType} onValueChange={setParseType}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="integer">Integer</SelectItem>
                            <SelectItem value="float">Float</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
            )}

            {type === 'productImage' && (
                <div className="grid gap-1.5 rounded-md border border-border p-3">
                    <Label>Product reference</Label>
                    <Select value={productImageReference} onValueChange={setProductImageReference}>
                        <SelectTrigger><SelectValue placeholder="Select product ID field" /></SelectTrigger>
                        <SelectContent>
                            {productReferenceOptions.length === 0 && (
                                <SelectItem value="productId">productId</SelectItem>
                            )}
                            {productReferenceOptions.map(candidate => (
                                <SelectItem key={candidate._id} value={candidate.id}>{candidate.label || candidate.id}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
            )}

            {type === 'element' && (
                <div className="grid gap-3 rounded-md border border-border p-3">
                    <p className="text-xs font-medium">Element settings controls</p>
                    <label className="flex items-center justify-between gap-3 text-xs">
                        <span>Visibility control</span>
                        <button
                            type="button"
                            onClick={() => setElementVisibilityEnabled(v => !v)}
                            className={cn('rounded border px-3 py-1 font-medium transition-colors',
                                elementVisibilityEnabled ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:text-foreground')}
                        >
                            {elementVisibilityEnabled ? 'On' : 'Off'}
                        </button>
                    </label>
                    {elementVisibilityEnabled && (
                        <div className="grid gap-1.5">
                            <Label>Visibility default</Label>
                            <Select value={elementVisibilityDefault} onValueChange={(value) => setElementVisibilityDefault(value as typeof VISIBILITY_OPTIONS[number])}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="show">Show</SelectItem>
                                    <SelectItem value="hide">Hide</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    )}
                    <label className="flex items-center justify-between gap-3 text-xs">
                        <span>Advanced settings group</span>
                        <button
                            type="button"
                            onClick={() => setElementAdvancedEnabled(v => !v)}
                            className={cn('rounded border px-3 py-1 font-medium transition-colors',
                                elementAdvancedEnabled ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:text-foreground')}
                        >
                            {elementAdvancedEnabled ? 'On' : 'Off'}
                        </button>
                    </label>
                    {elementAdvancedEnabled && (
                        <div className="grid gap-2">
                            <div className="grid gap-1.5">
                                <Label>Group label</Label>
                                <Input value={elementAdvancedLabel} onChange={(e) => setElementAdvancedLabel(e.target.value)} placeholder="Configuration" />
                            </div>
                            <div className="flex items-center justify-between">
                                <Label>Child inputs</Label>
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button type="button" variant="outline" size="sm" className="h-8 gap-1 text-xs">
                                            <Plus className="size-3.5" /> Add input
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent className="w-56">
                                        {CHILD_FIELD_GROUPS.map((group, groupIndex) => {
                                            const Icon = group.icon;
                                            return (
                                                <div key={group.label}>
                                                    {groupIndex > 0 && <DropdownMenuSeparator />}
                                                    <DropdownMenuLabel className="flex items-center gap-1.5">
                                                        <Icon className="size-3.5" /> {group.label}
                                                    </DropdownMenuLabel>
                                                    {group.types.map(childType => (
                                                        <DropdownMenuItem key={childType} onSelect={() => addChildField(childType)}>
                                                            {fieldTypeLabel(childType)}
                                                        </DropdownMenuItem>
                                                    ))}
                                                </div>
                                            );
                                        })}
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </div>
                            <div className="grid gap-1.5">
                                {elementAdvancedSettings.map((child, index) => (
                                    <ElementChildRow
                                        key={child._id}
                                        child={child}
                                        index={index}
                                        total={elementAdvancedSettings.length}
                                        onMove={moveChildField}
                                        onEdit={() => { setEditingChildField(child); setChildFieldDialogOpen(true); }}
                                        onDelete={() => setElementAdvancedSettings(prev => prev.filter(candidate => candidate._id !== child._id))}
                                    />
                                ))}
                                {elementAdvancedSettings.length === 0 && (
                                    <p className="rounded border border-dashed border-border px-2 py-3 text-center text-[11px] text-muted-foreground">No child inputs.</p>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            )}

            <div className="grid gap-3 rounded-md border border-border p-3">
                <div className="flex items-center justify-between gap-3">
                    <Label>Conditional display</Label>
                    <button
                        type="button"
                        onClick={() => setHasConditional(v => !v)}
                        className={cn('rounded border px-3 py-1 text-xs font-medium transition-colors',
                            hasConditional ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:text-foreground')}
                    >
                        {hasConditional ? 'On' : 'Off'}
                    </button>
                </div>
                {hasConditional && (
                    <div className="grid gap-3">
                        <div className="grid gap-1.5">
                            <Label>Input</Label>
                            <Select value={conditionalField} onValueChange={(value) => { setConditionalField(value); setConditionalValue(''); }}>
                                <SelectTrigger><SelectValue placeholder="Select controlling input" /></SelectTrigger>
                                <SelectContent>
                                    {conditionFieldOptions.length === 0 && (
                                        <SelectItem value="__none" disabled>No other inputs available</SelectItem>
                                    )}
                                    {conditionFieldOptions.map(candidate => (
                                        <SelectItem key={candidate._id} value={candidate.id}>{candidate.label || candidate.id}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="grid gap-1.5">
                                <Label>Condition</Label>
                                <Select value={conditionalOperator} onValueChange={(value) => setConditionalOperator(value as typeof CONDITIONAL_OPERATORS[number])}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="IN">In</SelectItem>
                                    <SelectItem value="NOT_IN">Not in</SelectItem>
                                    <SelectItem value="eq">Equals</SelectItem>
                                    <SelectItem value="not_eq">Does not equal</SelectItem>
                                </SelectContent>
                                </Select>
                            </div>
                            <div className="grid gap-1.5">
                                <Label>Value</Label>
                                {conditionalValueKind === 'boolean' ? (
                                    <Select value={conditionalValue || 'true'} onValueChange={setConditionalValue}>
                                        <SelectTrigger><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="true">True</SelectItem>
                                            <SelectItem value="false">False</SelectItem>
                                        </SelectContent>
                                    </Select>
                                ) : conditionalValueKind === 'select' && selectedConditionalField?.typeMeta?.selectOptions && isSelectOptionArray(selectedConditionalField.typeMeta.selectOptions) ? (
                                    <Select value={conditionalValue} onValueChange={setConditionalValue}>
                                        <SelectTrigger><SelectValue placeholder="Select value" /></SelectTrigger>
                                        <SelectContent>
                                            {selectedConditionalField.typeMeta.selectOptions.map(option => (
                                                <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                ) : (
                                    <Input
                                        type={conditionalValueKind === 'number' ? 'number' : 'text'}
                                        value={conditionalValue}
                                        onChange={(e) => setConditionalValue(e.target.value)}
                                        placeholder="Desired value"
                                    />
                                )}
                            </div>
                        </div>
                        {extraConditional && (
                            <p className="text-[11px] text-muted-foreground">
                                Extra keys from the existing conditional object are preserved on save.
                            </p>
                        )}
                    </div>
                )}
            </div>

            {extraTypeMeta && (
                <p className="text-[11px] text-muted-foreground">
                    Existing unsupported type metadata is preserved on save.
                </p>
            )}

            {jsonError && <p className="text-xs text-destructive">{jsonError}</p>}

            <DialogFooter>
                <Button variant="outline" onClick={onClose}>Cancel</Button>
                <Button onClick={handleSave} disabled={!fieldId.trim() || !label.trim()}>
                    {isNew ? 'Add field' : 'Save'}
                </Button>
            </DialogFooter>

            {type === 'element' && (
                <FieldEditorDialog
                    field={editingChildField}
                    availableFields={childAvailableFields}
                    open={childFieldDialogOpen}
                    onClose={() => setChildFieldDialogOpen(false)}
                    onSave={saveChildField}
                />
            )}
        </div>
    );
}

function ElementChildRow({
    child,
    index,
    total,
    onMove,
    onEdit,
    onDelete,
}: {
    child: BuilderField;
    index: number;
    total: number;
    onMove: (childId: string, direction: -1 | 1) => void;
    onEdit: () => void;
    onDelete: () => void;
}) {
    const fallbackLabel = child.label || child.id || 'Untitled input';
    const defaultText = defaultSummary(child.default);
    const conditionText = conditionalSummary(child);

    return (
        <div className="flex items-start gap-2 rounded-md border border-border bg-background px-2 py-2 text-xs">
            <GripVertical className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/50" />
            <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-1.5">
                    <Badge variant="outline" className="h-4 px-1.5 text-[10px]">{fieldTypeLabel(child.type)}</Badge>
                    <span className="truncate font-medium">{fallbackLabel}</span>
                    <code className="shrink-0 rounded bg-muted px-1 py-0.5 text-[10px] text-muted-foreground">{`{{${child.id || 'id'}}}`}</code>
                </div>
                {(defaultText || conditionText) && (
                    <div className="mt-1 flex min-w-0 flex-wrap gap-1">
                        {defaultText && <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">Default: {defaultText}</Badge>}
                        {conditionText && <Badge variant="outline" className="h-4 px-1.5 text-[10px]">When: {conditionText}</Badge>}
                    </div>
                )}
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
                <button
                    type="button"
                    aria-label={`Move ${fallbackLabel} up`}
                    onClick={() => onMove(child._id, -1)}
                    disabled={index === 0}
                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                >
                    <ArrowUp className="size-3.5" />
                </button>
                <button
                    type="button"
                    aria-label={`Move ${fallbackLabel} down`}
                    onClick={() => onMove(child._id, 1)}
                    disabled={index === total - 1}
                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                >
                    <ArrowDown className="size-3.5" />
                </button>
                <button
                    type="button"
                    aria-label={`Edit ${fallbackLabel}`}
                    onClick={onEdit}
                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                    <Pencil className="size-3.5" />
                </button>
                <button
                    type="button"
                    aria-label={`Delete ${fallbackLabel}`}
                    onClick={onDelete}
                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
                >
                    <Trash2 className="size-3.5" />
                </button>
            </div>
        </div>
    );
}

// ── Outer dialog shell ─────────────────────────────────────────────────────────

export function FieldEditorDialog({ field, availableFields = [], open, onClose, onSave }: Props) {
    const isNew = !field?._id || field._id.startsWith('__new__');
    // key forces FieldForm to remount (re-initialise state) each time field/open changes
    const formKey = `${field?._id ?? 'new'}-${String(open)}`;

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>{isNew ? 'Add field' : 'Edit field'}</DialogTitle>
                </DialogHeader>
                <FieldForm
                    key={formKey}
                    field={field}
                    availableFields={availableFields}
                    isNew={isNew}
                    onClose={onClose}
                    onSave={onSave}
                />
            </DialogContent>
        </Dialog>
    );
}
