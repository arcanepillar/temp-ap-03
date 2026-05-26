'use client';

/**
 * SchemaBuilder — drag-and-drop BC widget JSON schema editor.
 *
 * Renders the full schema as a tree of tabs, sections, and fields using
 * `@dnd-kit` for vertical drag reordering at each level. The builder maintains
 * its own React state (`BuilderSchemaItem[]`) and calls `onChange` with the
 * serialised BC JSON schema on every change.
 *
 * Supports all BC widget field types, nested `element` fields, `array` blocks
 * with per-item tabs, and `hidden` settings. Field details are edited in a
 * `FieldEditorDialog` modal to keep the main tree view focused on structure.
 *
 * `focusRequest` is driven externally (from the HTML editor clicking a variable)
 * to scroll and highlight the corresponding schema field, enabling bidirectional
 * navigation between the code and schema panels.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
    DndContext, PointerSensor, KeyboardSensor, useSensor, useSensors,
    closestCenter, type DragEndEvent,
} from '@dnd-kit/core';
import {
    SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy,
    arrayMove, useSortable,
} from '@dnd-kit/sortable';
import { restrictToVerticalAxis, restrictToParentElement } from '@dnd-kit/modifiers';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Plus, Trash2, Pencil, Code2, Wand2, Eye, SlidersHorizontal } from 'lucide-react';
import { Button } from '@arcane/ui';
import { Badge } from '@arcane/ui';
import { Input } from '@arcane/ui';
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@arcane/ui';
import { cn } from '@arcane/ui';
import {
    FIELD_TYPES,
    DEFAULT_VALUES,
    type BuilderArray,
    type BuilderField,
    type BuilderHidden,
    type BuilderHiddenSetting,
    type BuilderSchemaItem,
    type BuilderSection,
    type BuilderTab,
    type FieldType,
    type JsonValue,
} from './types';
import { FieldEditorDialog } from './field-editor-dialog';
import { TemplateVariables } from './template-variables';
import {
    fromBcSchema,
    fromBcSchemaWithReport,
    findSchemaFocusLocation,
    getSchemaFocusKey,
    toBcSchema,
    collectFieldIds,
    newArray,
    newHidden,
    newHiddenSetting,
    newTab,
    newSection,
} from './utils';
import type { TemplateSchemaFocusRequest } from '../template-authoring';

const VERTICAL_MODIFIERS = [restrictToVerticalAxis];
const VERTICAL_PARENT_MODIFIERS = [restrictToVerticalAxis, restrictToParentElement];

const isTab = (item: BuilderSchemaItem): item is BuilderTab => item.type === 'tab';
const isArrayItem = (item: BuilderSchemaItem): item is BuilderArray => item.type === 'array';
const isHiddenItem = (item: BuilderSchemaItem): item is BuilderHidden => item.type === 'hidden';

function parseJsonValue(value: string): JsonValue | undefined {
    if (!value.trim()) return undefined;
    return JSON.parse(value) as JsonValue;
}

function stringifyJsonValue(value: JsonValue | undefined) {
    return value === undefined ? '' : JSON.stringify(value, null, 2);
}

function collectBuilderFields(items: BuilderSchemaItem[]) {
    return items.flatMap<BuilderField>(item => {
        if (isHiddenItem(item)) return [];
        if (isArrayItem(item)) return item.schema.flatMap(tab => tab.sections.flatMap(section => section.settings.flatMap(flattenBuilderField)));
        return item.sections.flatMap(section => section.settings.flatMap(flattenBuilderField));
    });
}

function flattenBuilderField(field: BuilderField): BuilderField[] {
    return [field, ...(field.elementControls?.advanced?.settings ?? []).flatMap(flattenBuilderField)];
}

function formatDefaultSummary(value: BuilderField['default']) {
    if (value === undefined || value === null || value === '') return null;
    if (typeof value === 'string') return value.length > 24 ? `${value.slice(0, 24)}...` : value;
    if (typeof value === 'boolean') return value ? 'true' : 'false';
    if (typeof value === 'number') return String(value);
    return 'JSON';
}

function formatConditionalSummary(field: BuilderField) {
    const key = typeof field.conditional?.key === 'string'
        ? field.conditional.key
        : typeof field.conditional?.field === 'string'
            ? field.conditional.field
            : '';
    const operator = typeof field.conditional?.operator === 'string' ? field.conditional.operator : '';
    const value = field.conditional?.value;
    if (!key || !operator) return null;
    const displayValue = Array.isArray(value) ? value.join(', ') : String(value ?? '');
    return `${key} ${operator} ${displayValue}`.trim();
}

// ── Sortable field row ────────────────────────────────────────────────────────

function SortableFieldRow({
    field,
    onEdit,
    onDelete,
    focusKey,
    isHighlighted = false,
    registerFocusNode,
}: {
    field: BuilderField;
    onEdit: () => void;
    onDelete: () => void;
    focusKey: string;
    isHighlighted?: boolean;
    registerFocusNode?: (key: string) => (node: HTMLDivElement | null) => void;
}) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: field._id });
    const style: React.CSSProperties = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 };
    const typeInfo = FIELD_TYPES.find(t => t.type === field.type);
    const childCount = field.elementControls?.advanced?.settings.length ?? 0;
    const defaultSummary = formatDefaultSummary(field.default);
    const conditionalSummary = formatConditionalSummary(field);

    return (
        <div
            ref={(node) => {
                setNodeRef(node);
                registerFocusNode?.(focusKey)(node);
            }}
            style={style}
            tabIndex={-1}
            className={cn(
                'flex items-center gap-2 rounded border border-border bg-background px-2 py-1.5 text-xs transition-colors',
                isHighlighted && 'border-primary ring-2 ring-primary/25',
            )}
        >
            <button {...attributes} {...listeners} type="button" tabIndex={-1} className="cursor-grab text-muted-foreground/50 hover:text-muted-foreground active:cursor-grabbing">
                <GripVertical className="size-3.5" />
            </button>
            <span className="w-20 shrink-0 font-medium text-muted-foreground">{typeInfo?.label ?? field.type}</span>
            <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate font-medium">{field.label}</span>
                    {field.type === 'element' && childCount > 0 && (
                        <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                            {childCount} child{childCount === 1 ? '' : 'ren'}
                        </Badge>
                    )}
                    {field.elementControls?.visibility && (
                        <Badge variant="outline" className="h-4 gap-1 px-1.5 text-[10px]">
                            <Eye className="size-2.5" /> {field.elementControls.visibility.default}
                        </Badge>
                    )}
                    {field.elementControls?.advanced?.label && (
                        <Badge variant="outline" className="h-4 gap-1 px-1.5 text-[10px]">
                            <SlidersHorizontal className="size-2.5" /> {field.elementControls.advanced.label}
                        </Badge>
                    )}
                </div>
                {(defaultSummary || conditionalSummary) && (
                    <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[10px] text-muted-foreground">
                        {defaultSummary && <span className="truncate">Default: {defaultSummary}</span>}
                        {conditionalSummary && <span className="truncate">When: {conditionalSummary}</span>}
                    </div>
                )}
            </div>
            <code className="shrink-0 text-[10px] text-muted-foreground bg-muted px-1 py-0.5 rounded">
                {`{{${field.id}}}`}
            </code>
            <button type="button" aria-label={`Edit ${field.label || field.id}`} onClick={onEdit} className="shrink-0 text-muted-foreground hover:text-foreground ml-1">
                <Pencil className="size-3" />
            </button>
            <button type="button" aria-label={`Delete ${field.label || field.id}`} onClick={onDelete} className="shrink-0 text-muted-foreground hover:text-destructive">
                <Trash2 className="size-3" />
            </button>
        </div>
    );
}

// ── Section (draggable, owns its own field DnD context) ───────────────────────

function SortableSection({
    section,
    fieldScope,
    fieldArrayId,
    onUpdateLabel,
    onDelete,
    onAddField,
    onEditField,
    onDeleteField,
    onReorderFields,
    highlightedFocusKey,
    registerFocusNode,
}: {
    section: BuilderSection;
    fieldScope: 'root' | 'arrayField';
    fieldArrayId?: string;
    onUpdateLabel: (label: string) => void;
    onDelete: () => void;
    onAddField: () => void;
    onEditField: (field: BuilderField) => void;
    onDeleteField: (fieldId: string) => void;
    onReorderFields: (fieldIds: string[]) => void;
    highlightedFocusKey?: string | null;
    registerFocusNode?: (key: string) => (node: HTMLDivElement | null) => void;
}) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: section._id });
    const style: React.CSSProperties = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 };

    const sensors = useSensors(
        useSensor(PointerSensor),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );
    const fieldIds = useMemo(() => section.settings.map(f => f._id), [section.settings]);

    const handleFieldDragEnd = useCallback((event: DragEndEvent) => {
        const { active, over } = event;
        if (!over || active.id === over.id) return;
        const newOrder = arrayMove(fieldIds, fieldIds.indexOf(active.id as string), fieldIds.indexOf(over.id as string));
        onReorderFields(newOrder);
    }, [fieldIds, onReorderFields]);

    const [editingLabel, setEditingLabel] = useState(false);
    const [labelDraft, setLabelDraft] = useState(section.label);

    const commitLabel = () => {
        setEditingLabel(false);
        if (labelDraft.trim()) onUpdateLabel(labelDraft.trim());
    };

    return (
        <div ref={setNodeRef} style={style} className="rounded-lg border border-border bg-muted/20">
            {/* Section header */}
            <div className="flex items-center gap-2 px-3 py-2 border-b border-border">
                <button {...attributes} {...listeners} tabIndex={-1} className="cursor-grab text-muted-foreground/50 hover:text-muted-foreground active:cursor-grabbing">
                    <GripVertical className="size-3.5" />
                </button>
                {editingLabel ? (
                    <Input
                        autoFocus
                        value={labelDraft}
                        onChange={(e) => setLabelDraft(e.target.value)}
                        onBlur={commitLabel}
                        onKeyDown={(e) => e.key === 'Enter' && commitLabel()}
                        className="h-6 text-xs px-1 flex-1"
                    />
                ) : (
                    <button
                        className="flex-1 text-left text-xs font-semibold hover:text-primary transition-colors"
                        onClick={() => { setLabelDraft(section.label); setEditingLabel(true); }}
                    >
                        {section.label}
                    </button>
                )}
                <button onClick={onDelete} className="text-muted-foreground hover:text-destructive">
                    <Trash2 className="size-3.5" />
                </button>
            </div>

            {/* Fields */}
            <div className="flex flex-col gap-1.5 p-2">
                <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    modifiers={VERTICAL_PARENT_MODIFIERS}
                    onDragEnd={handleFieldDragEnd}
                >
                    <SortableContext items={fieldIds} strategy={verticalListSortingStrategy}>
                        {section.settings.map(field => (
                            <SortableFieldRow
                                key={field._id}
                                field={field}
                                onEdit={() => onEditField(field)}
                                onDelete={() => onDeleteField(field._id)}
                                focusKey={getSchemaFocusKey({
                                    scope: fieldScope,
                                    id: field.id.trim(),
                                    arrayId: fieldArrayId,
                                })}
                                isHighlighted={highlightedFocusKey === getSchemaFocusKey({
                                    scope: fieldScope,
                                    id: field.id.trim(),
                                    arrayId: fieldArrayId,
                                })}
                                registerFocusNode={registerFocusNode}
                            />
                        ))}
                    </SortableContext>
                </DndContext>

                {section.settings.length === 0 && (
                    <p className="text-[11px] text-muted-foreground text-center py-1">No fields yet.</p>
                )}

                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 w-full gap-1 border border-dashed border-border text-[11px]"
                    onClick={onAddField}
                >
                    <Plus className="size-3" /> Add field
                </Button>
            </div>
        </div>
    );
}

// ── Main schema builder ───────────────────────────────────────────────────────

interface Props {
    // Treated as initial-only (uncontrolled). Use a `key` change to reinitialize.
    defaultValue?: unknown;
    onChange: (schema: object[] | null) => void;
    showVariables?: boolean;
    focusRequest?: TemplateSchemaFocusRequest | null;
}

export function SchemaBuilder({ defaultValue, onChange, showVariables = true, focusRequest = null }: Props) {
    const [mode, setMode] = useState<'builder' | 'json'>('builder');
    const [items, setItems] = useState<BuilderSchemaItem[]>(() => fromBcSchema(defaultValue) ?? [newTab('Content')]);
    const tabs = useMemo(() => items.filter(isTab), [items]);
    const arrays = useMemo(() => items.filter(isArrayItem), [items]);
    const hiddenItems = useMemo(() => items.filter(isHiddenItem), [items]);
    const canAddTab = tabs.length === 0;
    const canAddArray = arrays.length === 0;
    const [activeTabId, setActiveTabId] = useState('');
    const [jsonStr, setJsonStr] = useState('');
    const [jsonError, setJsonError] = useState('');
    const [normalizationNotices, setNormalizationNotices] = useState<string[]>([]);
    const [highlightedFocusKey, setHighlightedFocusKey] = useState<string | null>(null);
    const focusNodeMapRef = useRef(new Map<string, HTMLDivElement>());
    const focusHighlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Stable ref to onChange so the emit effect doesn't need it in deps.
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;

    // Keep activeTabId pointing at a valid tab when tabs change structurally.
    const [prevTabs, setPrevTabs] = useState(tabs);
    if (prevTabs !== tabs) {
        setPrevTabs(tabs);
        setActiveTabId(id => tabs.find(t => t._id === id) ? id : (tabs[0]?._id ?? ''));
    }

    // Emit to parent on every local tabs change.
    // This effect is safe because SchemaBuilder is uncontrolled — the parent
    // must NOT pass the emitted value back in as defaultValue (use a key change instead).
    const isFirstRender = useRef(true);
    useEffect(() => {
        if (isFirstRender.current) { isFirstRender.current = false; return; }
        const schema = items.length > 0 ? toBcSchema(items) : null;
        onChangeRef.current(schema);
    }, [items]);

    const registerFocusNode = useCallback((key: string) => (node: HTMLDivElement | null) => {
        if (!key) return;
        if (node) {
            focusNodeMapRef.current.set(key, node);
            return;
        }
        focusNodeMapRef.current.delete(key);
    }, []);

    useEffect(() => {
        return () => {
            if (focusHighlightTimeoutRef.current !== null) {
                clearTimeout(focusHighlightTimeoutRef.current);
            }
        };
    }, []);

    useEffect(() => {
        if (!focusRequest) return;

        const location = findSchemaFocusLocation(items, focusRequest);
        if (!location) return;

        if (mode !== 'builder') {
            setMode('builder');
            return;
        }

        if (location.rootTabId && location.rootTabId !== activeTabId) {
            setActiveTabId(location.rootTabId);
            return;
        }

        const targetNode = focusNodeMapRef.current.get(location.focusKey);
        if (!targetNode) return;

        targetNode.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedFocusKey(location.focusKey);

        if (focusHighlightTimeoutRef.current !== null) {
            clearTimeout(focusHighlightTimeoutRef.current);
        }

        focusHighlightTimeoutRef.current = setTimeout(() => {
            setHighlightedFocusKey((current) => (current === location.focusKey ? null : current));
        }, 1800);
    }, [activeTabId, focusRequest, items, mode]);

    // Switch to JSON: populate textarea from current state
    const switchToJson = () => {
        setJsonStr(JSON.stringify(toBcSchema(items), null, 2));
        setJsonError('');
        setNormalizationNotices([]);
        setMode('json');
    };

    // Switch to builder: parse textarea
    const switchToBuilder = () => {
        try {
            const parsed = JSON.parse(jsonStr);
            const rebuilt = fromBcSchemaWithReport(parsed);
            if (!rebuilt) throw new Error('Invalid schema structure');
            setItems(rebuilt.items);
            setNormalizationNotices(rebuilt.notices.map(notice => notice.message));
            setJsonError('');
            setMode('builder');
        } catch {
            setJsonError('Invalid JSON — fix it before switching to builder.');
        }
    };

    // Field editor state
    const [editingField, setEditingField] = useState<BuilderField | null>(null);
    const [editContext, setEditContext] = useState<{
        scope: 'tab' | 'array';
        arrayId?: string;
        tabId: string;
        sectionId: string;
    } | null>(null);
    const [fieldDialogOpen, setFieldDialogOpen] = useState(false);

    // ── Tab mutations ─────────────────────────────────────────────────────────

    const sensors = useSensors(
        useSensor(PointerSensor),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );

    const handleSectionDragEnd = useCallback((event: DragEndEvent) => {
        const { active, over } = event;
        if (!over || active.id === over.id) return;
        setItems(prev => prev.map(item => {
            if (!isTab(item) || item._id !== activeTabId) return item;
            const ids = item.sections.map(s => s._id);
            return { ...item, sections: arrayMove(item.sections, ids.indexOf(active.id as string), ids.indexOf(over.id as string)) };
        }));
    }, [activeTabId]);

    const updateTab = (
        tabId: string,
        updater: (tab: BuilderTab) => BuilderTab,
        arrayId?: string,
    ) => {
        setItems(prev => prev.map(item => {
            if (arrayId) {
                if (!isArrayItem(item) || item._id !== arrayId) return item;
                return { ...item, schema: item.schema.map(tab => tab._id === tabId ? updater(tab) : tab) };
            }
            if (!isTab(item) || item._id !== tabId) return item;
            return updater(item);
        }));
    };

    const addTab = () => {
        if (!canAddTab) return;
        const t = newTab(`Tab ${tabs.length + 1}`);
        setItems(prev => [...prev, t]);
        setActiveTabId(t._id);
    };

    const addArray = () => {
        if (!canAddArray) return;
        setItems(prev => [...prev, newArray('Items')]);
    };

    const addHidden = () => setItems(prev => [...prev, newHidden()]);

    const deleteTab = (tabId: string) => {
        setItems(prev => {
            const next = prev.filter(item => !isTab(item) || item._id !== tabId);
            return next.some(isTab) ? next : [newTab('Content'), ...next];
        });
    };

    const renameTab = (tabId: string, label: string) =>
        updateTab(tabId, tab => ({ ...tab, label }));

    const addSection = () => {
        if (!activeTabId) return;
        updateTab(activeTabId, tab => ({ ...tab, sections: [...tab.sections, newSection()] }));
    };

    const updateArray = (arrayId: string, patch: Partial<BuilderArray>) =>
        setItems(prev => prev.map(item => isArrayItem(item) && item._id === arrayId ? { ...item, ...patch } : item));

    const deleteArray = (arrayId: string) =>
        setItems(prev => prev.filter(item => !isArrayItem(item) || item._id !== arrayId));

    const renameArrayTab = (arrayId: string, tabId: string, label: string) =>
        updateTab(tabId, tab => ({ ...tab, label }), arrayId);

    const deleteArrayTab = (arrayId: string, tabId: string) =>
        setItems(prev => prev.map(item => {
            if (!isArrayItem(item) || item._id !== arrayId) return item;
            const schema = item.schema.filter(tab => tab._id !== tabId);
            return { ...item, schema: schema.length > 0 ? schema : [newTab('Content')] };
        }));

    const addArraySection = (arrayId: string, tabId: string) =>
        updateTab(tabId, tab => ({ ...tab, sections: [...tab.sections, newSection()] }), arrayId);

    const reorderArraySections = (arrayId: string, tabId: string, activeId: string, overId: string) =>
        updateTab(tabId, tab => {
            const ids = tab.sections.map(s => s._id);
            return { ...tab, sections: arrayMove(tab.sections, ids.indexOf(activeId), ids.indexOf(overId)) };
        }, arrayId);

    // ── Section mutations ─────────────────────────────────────────────────────

    const updateSection = (tabId: string, sectionId: string, patch: Partial<BuilderSection>, arrayId?: string) =>
        updateTab(tabId, tab => ({
            ...tab,
            sections: tab.sections.map(s => s._id !== sectionId ? s : { ...s, ...patch }),
        }), arrayId);

    const deleteSection = (tabId: string, sectionId: string, arrayId?: string) =>
        updateTab(tabId, tab => ({
            ...tab,
            sections: tab.sections.filter(s => s._id !== sectionId),
        }), arrayId);

    const reorderFields = (tabId: string, sectionId: string, orderedIds: string[], arrayId?: string) =>
        updateTab(tabId, tab => ({
            ...tab,
            sections: tab.sections.map(s => s._id !== sectionId ? s : {
                ...s,
                settings: orderedIds.map(id => s.settings.find(f => f._id === id)!).filter(Boolean),
            }),
        }), arrayId);

    // ── Field mutations ───────────────────────────────────────────────────────

    const openAddField = (tabId: string, sectionId: string, arrayId?: string) => {
        const type: FieldType = 'text';
        setEditContext({ scope: arrayId ? 'array' : 'tab', arrayId, tabId, sectionId });
        setEditingField({ _id: '__new__', type, id: '', label: '', default: DEFAULT_VALUES[type] });
        setFieldDialogOpen(true);
    };

    const openEditField = (tabId: string, sectionId: string, field: BuilderField, arrayId?: string) => {
        setEditContext({ scope: arrayId ? 'array' : 'tab', arrayId, tabId, sectionId });
        setEditingField(field);
        setFieldDialogOpen(true);
    };

    const handleFieldSave = (saved: BuilderField) => {
        if (!editContext) return;
        const { tabId, sectionId, arrayId } = editContext;
        updateTab(tabId, tab => ({
            ...tab,
            sections: tab.sections.map(s => {
                if (s._id !== sectionId) return s;
                const exists = s.settings.find(f => f._id === saved._id);
                return {
                    ...s,
                    settings: exists
                        ? s.settings.map(f => f._id === saved._id ? saved : f)
                        : [...s.settings, saved],
                };
            }),
        }), arrayId);
        setFieldDialogOpen(false);
    };

    const deleteField = (tabId: string, sectionId: string, fieldId: string, arrayId?: string) =>
        updateTab(tabId, tab => ({
            ...tab,
            sections: tab.sections.map(s => s._id !== sectionId ? s : {
                ...s, settings: s.settings.filter(f => f._id !== fieldId),
            }),
        }), arrayId);

    const deleteHidden = (hiddenId: string) =>
        setItems(prev => prev.filter(item => !isHiddenItem(item) || item._id !== hiddenId));

    const updateHiddenSetting = (hiddenId: string, settingId: string, patch: Partial<BuilderHiddenSetting>) =>
        setItems(prev => prev.map(item => {
            if (!isHiddenItem(item) || item._id !== hiddenId) return item;
            return {
                ...item,
                settings: item.settings.map(setting => setting._id === settingId ? { ...setting, ...patch } : setting),
            };
        }));

    const addHiddenSetting = (hiddenId: string) =>
        setItems(prev => prev.map(item => isHiddenItem(item) && item._id === hiddenId
            ? { ...item, settings: [...item.settings, newHiddenSetting()] }
            : item));

    const deleteHiddenSetting = (hiddenId: string, settingId: string) =>
        setItems(prev => prev.map(item => {
            if (!isHiddenItem(item) || item._id !== hiddenId) return item;
            return { ...item, settings: item.settings.filter(setting => setting._id !== settingId) };
        }));

    // ── Variables hint panel ──────────────────────────────────────────────────

    const allFields = collectFieldIds(items);
    const builderFields = useMemo(() => collectBuilderFields(items), [items]);
    const activeTab = tabs.find(t => t._id === activeTabId) ?? tabs[0];
    const activeSectionIds = useMemo(
        () => activeTab?.sections.map(s => s._id) ?? [],
        [activeTab],
    );

    return (
        <div className="flex flex-col gap-3">
            {/* Mode toggle */}
            <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">Schema</span>
                <div className="flex items-center gap-1 rounded-md border border-border p-0.5">
                    <button
                        type="button"
                        onClick={() => mode === 'json' ? switchToBuilder() : undefined}
                        className={cn('flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition-colors',
                            mode === 'builder' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground')}
                    >
                        <Wand2 className="size-3" /> Builder
                    </button>
                    <button
                        type="button"
                        onClick={() => mode === 'builder' ? switchToJson() : undefined}
                        className={cn('flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition-colors',
                            mode === 'json' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground')}
                    >
                        <Code2 className="size-3" /> JSON
                    </button>
                </div>
            </div>

            {/* JSON mode */}
            {mode === 'json' && (
                <div className="flex flex-col gap-1">
                    <textarea
                        value={jsonStr}
                        onChange={(e) => { setJsonStr(e.target.value); setJsonError(''); }}
                        rows={12}
                        className="w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-ring resize-y"
                    />
                    {jsonError && <p className="text-xs text-destructive">{jsonError}</p>}
                    <p className="text-xs text-muted-foreground">
                        Switch to Builder to parse and visually edit. Changes here sync when you switch back.
                    </p>
                </div>
            )}

            {/* Builder mode */}
            {mode === 'builder' && (
                <div className="flex flex-col gap-3">
                    {normalizationNotices.length > 0 && (
                        <div className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                            {normalizationNotices.map(notice => (
                                <p key={notice}>{notice}</p>
                            ))}
                        </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                        <Button type="button" variant="outline" size="sm" className="gap-1 text-xs" onClick={addTab} disabled={!canAddTab}>
                            <Plus className="size-3" /> Tab
                        </Button>
                        <Button type="button" variant="outline" size="sm" className="gap-1 text-xs" onClick={addArray} disabled={!canAddArray}>
                            <Plus className="size-3" /> Array
                        </Button>
                        <Button type="button" variant="outline" size="sm" className="gap-1 text-xs" onClick={addHidden}>
                            <Plus className="size-3" /> Hidden
                        </Button>
                    </div>

                    <div className="rounded-lg border border-border overflow-hidden">
                        {/* Tab bar */}
                        <div className="flex items-center gap-0 border-b border-border bg-muted/40 overflow-x-auto">
                            {tabs.map(tab => (
                                <TabButton
                                    key={tab._id}
                                    tab={tab}
                                    isActive={tab._id === activeTabId}
                                    onClick={() => setActiveTabId(tab._id)}
                                    onRename={(label) => renameTab(tab._id, label)}
                                    onDelete={tabs.length > 1 ? () => deleteTab(tab._id) : undefined}
                                />
                            ))}
                        </div>

                        {/* Active tab content */}
                        <div className="p-3 flex flex-col gap-2">
                            {activeTab && (
                                <DndContext
                                    sensors={sensors}
                                    collisionDetection={closestCenter}
                                    modifiers={VERTICAL_MODIFIERS}
                                    onDragEnd={handleSectionDragEnd}
                                >
                                    <SortableContext
                                        items={activeSectionIds}
                                        strategy={verticalListSortingStrategy}
                                    >
                                        {activeTab.sections.map(section => (
                                            <SortableSection
                                                key={section._id}
                                                section={section}
                                                fieldScope="root"
                                                onUpdateLabel={(label) => updateSection(activeTab._id, section._id, { label })}
                                                onDelete={() => deleteSection(activeTab._id, section._id)}
                                                onAddField={() => openAddField(activeTab._id, section._id)}
                                                onEditField={(field) => openEditField(activeTab._id, section._id, field)}
                                                onDeleteField={(fieldId) => deleteField(activeTab._id, section._id, fieldId)}
                                                onReorderFields={(ids) => reorderFields(activeTab._id, section._id, ids)}
                                                highlightedFocusKey={highlightedFocusKey}
                                                registerFocusNode={registerFocusNode}
                                            />
                                        ))}
                                    </SortableContext>
                                </DndContext>
                            )}

                            {activeTab?.sections.length === 0 && (
                                <p className="text-xs text-muted-foreground text-center py-3">No sections. Add one below.</p>
                            )}

                            {!activeTab && (
                                <p className="text-xs text-muted-foreground text-center py-3">No top-level tabs. Add one above.</p>
                            )}

                            {activeTab && (
                                <Button variant="outline" size="sm" className="border-dashed w-full gap-1 text-xs" onClick={addSection}>
                                    <Plus className="size-3" /> Add section
                                </Button>
                            )}
                        </div>
                    </div>

                    {arrays.map(array => (
                        <ArraySchemaCard
                            key={array._id}
                            array={array}
                            onUpdate={(patch) => updateArray(array._id, patch)}
                            onDelete={() => deleteArray(array._id)}
                            onRenameTab={(tabId, label) => renameArrayTab(array._id, tabId, label)}
                            onDeleteTab={(tabId) => deleteArrayTab(array._id, tabId)}
                            onAddSection={(tabId) => addArraySection(array._id, tabId)}
                            onReorderSections={(tabId, activeId, overId) => reorderArraySections(array._id, tabId, activeId, overId)}
                            onUpdateSection={(tabId, sectionId, patch) => updateSection(tabId, sectionId, patch, array._id)}
                            onDeleteSection={(tabId, sectionId) => deleteSection(tabId, sectionId, array._id)}
                            onAddField={(tabId, sectionId) => openAddField(tabId, sectionId, array._id)}
                            onEditField={(tabId, sectionId, field) => openEditField(tabId, sectionId, field, array._id)}
                            onDeleteField={(tabId, sectionId, fieldId) => deleteField(tabId, sectionId, fieldId, array._id)}
                            onReorderFields={(tabId, sectionId, ids) => reorderFields(tabId, sectionId, ids, array._id)}
                            highlightedFocusKey={highlightedFocusKey}
                            registerFocusNode={registerFocusNode}
                        />
                    ))}

                    {hiddenItems.map(hidden => (
                        <HiddenSchemaCard
                            key={hidden._id}
                            hidden={hidden}
                            onDelete={() => deleteHidden(hidden._id)}
                            onAddSetting={() => addHiddenSetting(hidden._id)}
                            onUpdateSetting={(settingId, patch) => updateHiddenSetting(hidden._id, settingId, patch)}
                            onDeleteSetting={(settingId) => deleteHiddenSetting(hidden._id, settingId)}
                            highlightedFocusKey={highlightedFocusKey}
                            registerFocusNode={registerFocusNode}
                        />
                    ))}
                </div>
            )}

            {/* Variables reference */}
            {showVariables && <TemplateVariables variables={allFields} />}

            <FieldEditorDialog
                field={editingField}
                availableFields={builderFields}
                open={fieldDialogOpen}
                onClose={() => setFieldDialogOpen(false)}
                onSave={handleFieldSave}
            />
        </div>
    );
}

// ── Top-level array schema card ───────────────────────────────────────────────

function ArraySchemaCard({
    array,
    onUpdate,
    onDelete,
    onRenameTab,
    onDeleteTab,
    onAddSection,
    onReorderSections,
    onUpdateSection,
    onDeleteSection,
    onAddField,
    onEditField,
    onDeleteField,
    onReorderFields,
    highlightedFocusKey,
    registerFocusNode,
}: {
    array: BuilderArray;
    onUpdate: (patch: Partial<BuilderArray>) => void;
    onDelete: () => void;
    onRenameTab: (tabId: string, label: string) => void;
    onDeleteTab: (tabId: string) => void;
    onAddSection: (tabId: string) => void;
    onReorderSections: (tabId: string, activeId: string, overId: string) => void;
    onUpdateSection: (tabId: string, sectionId: string, patch: Partial<BuilderSection>) => void;
    onDeleteSection: (tabId: string, sectionId: string) => void;
    onAddField: (tabId: string, sectionId: string) => void;
    onEditField: (tabId: string, sectionId: string, field: BuilderField) => void;
    onDeleteField: (tabId: string, sectionId: string, fieldId: string) => void;
    onReorderFields: (tabId: string, sectionId: string, ids: string[]) => void;
    highlightedFocusKey?: string | null;
    registerFocusNode?: (key: string) => (node: HTMLDivElement | null) => void;
}) {
    const sensors = useSensors(
        useSensor(PointerSensor),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );
    const arrayFocusKey = getSchemaFocusKey({ scope: 'array', id: array.id.trim() });

    return (
        <div
            ref={registerFocusNode?.(arrayFocusKey)}
            className={cn(
                'rounded-lg border border-border overflow-hidden transition-colors',
                highlightedFocusKey === arrayFocusKey && 'border-primary ring-2 ring-primary/25',
            )}
        >
            <div className="flex items-center justify-between border-b border-border bg-muted/40 px-3 py-2">
                <div>
                    <p className="text-xs font-semibold">Array</p>
                    <p className="text-[11px] text-muted-foreground">Top-level collection schema</p>
                </div>
                <button type="button" onClick={onDelete} className="text-muted-foreground hover:text-destructive">
                    <Trash2 className="size-3.5" />
                </button>
            </div>

            <div className="grid gap-3 p-3">
                <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-1.5">
                        <label className="text-xs font-medium">Label</label>
                        <Input value={array.label} onChange={(e) => onUpdate({ label: e.target.value })} />
                    </div>
                    <div className="grid gap-1.5">
                        <label className="text-xs font-medium">ID</label>
                        <Input value={array.id} onChange={(e) => onUpdate({ id: e.target.value })} className="font-mono text-sm" />
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-1.5">
                        <label className="text-xs font-medium">Default count</label>
                        <Input type="number" value={array.defaultCount} onChange={(e) => onUpdate({ defaultCount: Number(e.target.value) })} />
                    </div>
                    <div className="grid gap-1.5">
                        <label className="text-xs font-medium">Entry label</label>
                        <Input value={array.entryLabel} onChange={(e) => onUpdate({ entryLabel: e.target.value })} />
                    </div>
                </div>

                <JsonValueTextarea
                    label="Thumbnail JSON"
                    value={array.thumbnail}
                    placeholder='"imageUrl.src"'
                    onChange={(thumbnail) => onUpdate({ thumbnail })}
                />

                <div className="grid gap-2">
                    <div className="flex items-center justify-between">
                        <p className="text-xs font-medium">Array item schema</p>
                        <p className="text-[11px] text-muted-foreground">One BigCommerce tab</p>
                    </div>

                    {array.schema.map(tab => {
                        const sectionIds = tab.sections.map(section => section._id);
                        return (
                            <div key={tab._id} className="rounded-md border border-border bg-background">
                                <div className="flex items-center gap-2 border-b border-border bg-muted/20 px-2 py-2">
                                    <Input
                                        value={tab.label}
                                        onChange={(e) => onRenameTab(tab._id, e.target.value)}
                                        className="h-7 text-xs"
                                    />
                                    {array.schema.length > 1 && (
                                        <button type="button" onClick={() => onDeleteTab(tab._id)} className="text-muted-foreground hover:text-destructive">
                                            <Trash2 className="size-3.5" />
                                        </button>
                                    )}
                                </div>

                                <div className="flex flex-col gap-2 p-2">
                                    <DndContext
                                        sensors={sensors}
                                        collisionDetection={closestCenter}
                                        modifiers={VERTICAL_MODIFIERS}
                                        onDragEnd={(event: DragEndEvent) => {
                                            const { active, over } = event;
                                            if (!over || active.id === over.id) return;
                                            onReorderSections(tab._id, active.id as string, over.id as string);
                                        }}
                                    >
                                        <SortableContext items={sectionIds} strategy={verticalListSortingStrategy}>
                                            {tab.sections.map(section => (
                                                <SortableSection
                                                    key={section._id}
                                                    section={section}
                                                    fieldScope="arrayField"
                                                    fieldArrayId={array.id.trim()}
                                                    onUpdateLabel={(label) => onUpdateSection(tab._id, section._id, { label })}
                                                    onDelete={() => onDeleteSection(tab._id, section._id)}
                                                    onAddField={() => onAddField(tab._id, section._id)}
                                                    onEditField={(field) => onEditField(tab._id, section._id, field)}
                                                    onDeleteField={(fieldId) => onDeleteField(tab._id, section._id, fieldId)}
                                                    onReorderFields={(ids) => onReorderFields(tab._id, section._id, ids)}
                                                    highlightedFocusKey={highlightedFocusKey}
                                                    registerFocusNode={registerFocusNode}
                                                />
                                            ))}
                                        </SortableContext>
                                    </DndContext>

                                    {tab.sections.length === 0 && (
                                        <p className="py-2 text-center text-xs text-muted-foreground">No sections. Add one below.</p>
                                    )}

                                    <Button type="button" variant="outline" size="sm" className="border-dashed w-full gap-1 text-xs" onClick={() => onAddSection(tab._id)}>
                                        <Plus className="size-3" /> Add section
                                    </Button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}

// ── Top-level hidden schema card ──────────────────────────────────────────────

function HiddenSchemaCard({
    hidden,
    onDelete,
    onAddSetting,
    onUpdateSetting,
    onDeleteSetting,
    highlightedFocusKey,
    registerFocusNode,
}: {
    hidden: BuilderHidden;
    onDelete: () => void;
    onAddSetting: () => void;
    onUpdateSetting: (settingId: string, patch: Partial<BuilderHiddenSetting>) => void;
    onDeleteSetting: (settingId: string) => void;
    highlightedFocusKey?: string | null;
    registerFocusNode?: (key: string) => (node: HTMLDivElement | null) => void;
}) {
    return (
        <div className="rounded-lg border border-border overflow-hidden">
            <div className="flex items-center justify-between border-b border-border bg-muted/40 px-3 py-2">
                <div>
                    <p className="text-xs font-semibold">Hidden</p>
                    <p className="text-[11px] text-muted-foreground">Top-level settings without Page Builder controls</p>
                </div>
                <button type="button" onClick={onDelete} className="text-muted-foreground hover:text-destructive">
                    <Trash2 className="size-3.5" />
                </button>
            </div>

            <div className="flex flex-col gap-2 p-3">
                {hidden.settings.map(setting => (
                    <HiddenSettingRow
                        key={setting._id}
                        setting={setting}
                        isHighlighted={highlightedFocusKey === getSchemaFocusKey({ scope: 'hidden', id: setting.id.trim() })}
                        registerFocusNode={registerFocusNode}
                        onUpdate={(patch) => onUpdateSetting(setting._id, patch)}
                        onDelete={() => onDeleteSetting(setting._id)}
                    />
                ))}

                {hidden.settings.length === 0 && (
                    <p className="py-2 text-center text-xs text-muted-foreground">No hidden settings.</p>
                )}

                <Button type="button" variant="outline" size="sm" className="border-dashed w-full gap-1 text-xs" onClick={onAddSetting}>
                    <Plus className="size-3" /> Add hidden setting
                </Button>
            </div>
        </div>
    );
}

function HiddenSettingRow({
    setting,
    isHighlighted,
    registerFocusNode,
    onUpdate,
    onDelete,
}: {
    setting: BuilderHiddenSetting;
    isHighlighted: boolean;
    registerFocusNode?: (key: string) => (node: HTMLDivElement | null) => void;
    onUpdate: (patch: Partial<BuilderHiddenSetting>) => void;
    onDelete: () => void;
}) {
    const hiddenRowId = useId();
    const idInputId = `${hiddenRowId}-id`;

    return (
        <div
            ref={registerFocusNode?.(getSchemaFocusKey({ scope: 'hidden', id: setting.id.trim() }))}
            className={cn(
                'grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] items-start gap-2 rounded-md border border-border bg-background p-2 transition-colors',
                isHighlighted && 'border-primary ring-2 ring-primary/25',
            )}
        >
            <div className="grid gap-1.5">
                <label htmlFor={idInputId} className="text-xs font-medium">ID</label>
                <Input
                    id={idInputId}
                    value={setting.id}
                    onChange={(e) => onUpdate({ id: e.target.value })}
                    className="font-mono text-sm"
                />
            </div>
            <HiddenDefaultEditor
                setting={setting}
                onChange={onUpdate}
            />
            <button type="button" onClick={onDelete} className="mt-7 text-muted-foreground hover:text-destructive">
                <Trash2 className="size-3.5" />
            </button>
        </div>
    );
}

function HiddenDefaultEditor({
    setting,
    onChange,
}: {
    setting: BuilderHiddenSetting;
    onChange: (patch: Partial<BuilderHiddenSetting>) => void;
}) {
    const hiddenDefaultId = useId();
    const mode = setting.defaultMode ?? (typeof setting.default === 'string' || setting.default === undefined ? 'string' : 'json');
    const [jsonDraft, setJsonDraft] = useState(() => stringifyJsonValue(setting.default));
    const [error, setError] = useState('');
    const defaultControlId = `${hiddenDefaultId}-default`;

    const commitJson = () => {
        try {
            onChange({ default: parseJsonValue(jsonDraft), defaultMode: 'json' });
            setError('');
        } catch {
            setError('Invalid JSON');
        }
    };

    return (
        <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
                <label htmlFor={defaultControlId} className="text-xs font-medium">Default</label>
                <Select
                    value={mode}
                    onValueChange={(value) => {
                        const defaultMode = value as BuilderHiddenSetting['defaultMode'];
                        if (defaultMode === 'string') {
                            onChange({ default: typeof setting.default === 'string' ? setting.default : '', defaultMode });
                            return;
                        }
                        const nextDefault = setting.default === undefined ? '' : setting.default;
                        setJsonDraft(stringifyJsonValue(nextDefault));
                        onChange({ default: nextDefault, defaultMode });
                    }}
                >
                    <SelectTrigger className="h-7 w-24 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value="string">String</SelectItem>
                        <SelectItem value="json">JSON</SelectItem>
                    </SelectContent>
                </Select>
            </div>
            {mode === 'string' ? (
                <Input
                    id={defaultControlId}
                    value={typeof setting.default === 'string' ? setting.default : ''}
                    onChange={(e) => onChange({ default: e.target.value, defaultMode: 'string' })}
                    placeholder="Sample title text"
                />
            ) : (
                <>
                    <textarea
                        id={defaultControlId}
                        value={jsonDraft}
                        onChange={(e) => { setJsonDraft(e.target.value); setError(''); }}
                        onBlur={commitJson}
                        rows={3}
                        placeholder='"Sample title text"'
                        className="w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-ring resize-y"
                    />
                    {error && <p className="text-xs text-destructive">{error}</p>}
                </>
            )}
        </div>
    );
}

function JsonValueTextarea({
    label,
    value,
    placeholder,
    onChange,
}: {
    label: string;
    value?: JsonValue;
    placeholder?: string;
    onChange: (value: JsonValue | undefined) => void;
}) {
    const textareaId = useId();
    const [draft, setDraft] = useState(() => stringifyJsonValue(value));
    const [error, setError] = useState('');

    const commit = () => {
        try {
            onChange(parseJsonValue(draft));
            setError('');
        } catch {
            setError('Invalid JSON');
        }
    };

    return (
        <div className="grid gap-1.5">
            <label htmlFor={textareaId} className="text-xs font-medium">{label}</label>
            <textarea
                id={textareaId}
                value={draft}
                onChange={(e) => { setDraft(e.target.value); setError(''); }}
                onBlur={commit}
                rows={3}
                placeholder={placeholder}
                className="w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-ring resize-y"
            />
            {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
    );
}

// ── Tab button with inline rename ─────────────────────────────────────────────

function TabButton({
    tab, isActive, onClick, onRename, onDelete,
}: {
    tab: BuilderTab;
    isActive: boolean;
    onClick: () => void;
    onRename: (label: string) => void;
    onDelete?: () => void;
}) {
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(tab.label);

    const commit = () => {
        setEditing(false);
        if (draft.trim()) onRename(draft.trim());
        else setDraft(tab.label);
    };

    return (
        <div className={cn(
            'group flex items-center border-b-2 transition-colors',
            isActive ? 'border-primary bg-background' : 'border-transparent hover:bg-muted/60',
        )}>
            {editing ? (
                <Input
                    autoFocus
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={commit}
                    onKeyDown={(e) => e.key === 'Enter' && commit()}
                    className="h-7 w-20 rounded-none border-0 text-xs px-2 focus-visible:ring-0"
                />
            ) : (
                <button
                    type="button"
                    onClick={onClick}
                    onDoubleClick={() => { setDraft(tab.label); setEditing(true); }}
                    className="px-3 py-2 text-xs font-medium whitespace-nowrap"
                >
                    {tab.label}
                </button>
            )}
            {onDelete && (
                <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onDelete(); }}
                    className="pr-2 text-muted-foreground/0 group-hover:text-muted-foreground hover:text-destructive! transition-colors"
                >
                    <Trash2 className="size-3" />
                </button>
            )}
        </div>
    );
}
