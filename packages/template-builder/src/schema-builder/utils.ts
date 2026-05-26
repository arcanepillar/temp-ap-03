import type {
    BuilderArray,
    BuilderField,
    BuilderHidden,
    BuilderHiddenSetting,
    BuilderSchemaItem,
    BuilderSection,
    BuilderTab,
    FieldType,
    JsonValue,
} from './types';
import type { TemplateSchemaReference, TemplateVariable } from '../template-authoring';

/**
 * @module schema-builder/utils
 * Conversion and manipulation utilities for the BC widget schema builder.
 *
 * The two main conversion functions are:
 * - `fromBcSchema` — parses a raw BC widget JSON schema into `BuilderSchemaItem[]`.
 * - `toBcSchema` — serialises `BuilderSchemaItem[]` back to a BC-compatible JSON schema.
 *
 * BigCommerce supports only one tab at the root level and one tab per array schema.
 * `normalizeBuilderSchemaItemsWithReport` enforces this constraint by merging extra
 * tabs into the first tab and reporting the merges as notices shown to the author.
 *
 * Similarly, only one root-level `array` block is representable in a BC schema.
 * Extra arrays with the same `id` are merged; extra arrays with different `id`s are skipped.
 */

/** Generates a UUID for React list keys and DnD identifiers. Not included in exported BC schema. */
export const uid = () => crypto.randomUUID();

export interface SchemaNormalizationNotice {
    level: 'info' | 'warning';
    message: string;
}

// ── BC schema → builder state ─────────────────────────────────────────────────

/**
 * Parses a raw BC widget JSON schema into the builder's internal `BuilderSchemaItem[]` state.
 * Returns `null` for empty, non-array, or unparseable schemas so callers can fall back to defaults.
 */
export function fromBcSchema(schema: unknown): BuilderSchemaItem[] | null {
    return fromBcSchemaWithReport(schema)?.items ?? null;
}

/**
 * Like `fromBcSchema` but also returns normalisation notices.
 * Notices describe structural changes made during parsing (merged tabs, merged arrays)
 * so the author can understand why the loaded schema may look different from what they expect.
 */
export function fromBcSchemaWithReport(schema: unknown): { items: BuilderSchemaItem[]; notices: SchemaNormalizationNotice[] } | null {
    if (!Array.isArray(schema) || schema.length === 0) return null;
    try {
        return normalizeBuilderSchemaItemsWithReport((schema as RawSchemaItem[]).map(parseSchemaItem));
    } catch {
        return null;
    }
}

// ── Builder state → BC schema ─────────────────────────────────────────────────

/**
 * Serialises the builder's `BuilderSchemaItem[]` state to a BC-compatible widget JSON schema.
 *
 * Applies normalisation first to enforce BC constraints (one root tab, one array).
 * Internal `_id` fields and `elementControls` are excluded from the output.
 */
export function toBcSchema(items: BuilderSchemaItem[]): object[] {
    return normalizeBuilderSchemaItems(items).map(schemaItemToBc);
}

export function normalizeBuilderSchemaItems(items: BuilderSchemaItem[]): BuilderSchemaItem[] {
    return normalizeBuilderSchemaItemsWithReport(items).items;
}

export function normalizeBuilderSchemaItemsWithReport(items: BuilderSchemaItem[]): { items: BuilderSchemaItem[]; notices: SchemaNormalizationNotice[] } {
    const notices: SchemaNormalizationNotice[] = [];
    const counters = {
        mergedRootTabs: 0,
        mergedArrayTabs: 0,
        mergedDuplicateArrays: 0,
        skippedArrays: 0,
    };
    const normalized: BuilderSchemaItem[] = [];
    let rootTab: BuilderTab | null = null;
    let rootArray: BuilderArray | null = null;

    for (const item of items) {
        if (item.type === 'tab') {
            if (!rootTab) {
                rootTab = normalizeTabGroup([item], counters);
                normalized.push(rootTab);
                continue;
            }

            mergeTabsInto(rootTab, [item], counters, 'root');
            continue;
        }

        if (item.type === 'array') {
            const normalizedArray = normalizeArray(item, counters);

            if (!rootArray) {
                rootArray = normalizedArray;
                normalized.push(rootArray);
                continue;
            }

            if (rootArray.id.trim() && rootArray.id.trim() === normalizedArray.id.trim()) {
                mergeTabsInto(rootArray.schema[0], normalizedArray.schema, counters, 'array');
                counters.mergedDuplicateArrays += 1;
                continue;
            }

            counters.skippedArrays += 1;
            continue;
        }

        normalized.push(item);
    }

    if (counters.mergedRootTabs > 0) {
        notices.push({
            level: 'info',
            message: `Merged ${counters.mergedRootTabs + 1} root tabs into one BigCommerce-compatible tab.`,
        });
    }
    if (counters.mergedArrayTabs > 0) {
        notices.push({
            level: 'info',
            message: `Merged ${counters.mergedArrayTabs + 1} array item tabs into one BigCommerce-compatible tab.`,
        });
    }
    if (counters.mergedDuplicateArrays > 0) {
        notices.push({
            level: 'info',
            message: `Merged ${counters.mergedDuplicateArrays + 1} root arrays with the same ID into one array schema.`,
        });
    }
    if (counters.skippedArrays > 0) {
        notices.push({
            level: 'warning',
            message: `Skipped ${counters.skippedArrays} extra root array${counters.skippedArrays === 1 ? '' : 's'} because only one root array can be represented safely.`,
        });
    }

    return { items: normalized, notices };
}

function normalizeArray(array: BuilderArray, counters: { mergedArrayTabs: number }): BuilderArray {
    return {
        ...array,
        schema: [normalizeTabGroup(array.schema.length > 0 ? array.schema : [newTab('Content')], counters)],
    };
}

function normalizeTabGroup(tabs: BuilderTab[], counters: { mergedArrayTabs: number }): BuilderTab {
    const [firstTab, ...rest] = tabs.length > 0 ? tabs : [newTab('Tab')];
    const normalized: BuilderTab = {
        ...firstTab,
        sections: firstTab.sections.map(section => ({ ...section })),
    };

    for (const tab of rest) {
        mergeTabSections(normalized, tab);
        counters.mergedArrayTabs += 1;
    }

    return normalized;
}

function mergeTabsInto(
    target: BuilderTab,
    tabs: BuilderTab[],
    counters: { mergedRootTabs: number; mergedArrayTabs: number },
    scope: 'root' | 'array',
) {
    for (const tab of tabs) {
        mergeTabSections(target, tab);
        if (scope === 'root') counters.mergedRootTabs += 1;
        else counters.mergedArrayTabs += 1;
    }
}

function mergeTabSections(target: BuilderTab, source: BuilderTab) {
    const shouldPrefix = source._id !== target._id;

    target.sections = [
        ...target.sections,
        ...source.sections.map(section => ({
            ...section,
            label: shouldPrefix ? mergedSectionLabel(source.label, section.label) : section.label,
        })),
    ];
}

function mergedSectionLabel(tabLabel: string, sectionLabel?: string) {
    const tab = tabLabel.trim();
    const section = sectionLabel?.trim() || '';

    if (!tab) return section || 'Section';
    if (!section || section === 'Section' || section === tab) return tab;
    return `${tab} - ${section}`;
}

function schemaItemToBc(item: BuilderSchemaItem): object {
    if (item.type === 'array') return arrayToBc(item);
    if (item.type === 'hidden') return hiddenToBc(item);
    return tabToBc(item);
}

function tabToBc(tab: BuilderTab): object {
    return {
        type: 'tab',
        label: tab.label,
        sections: tab.sections.map(section => ({
            type: 'section',
            label: section.label,
            settings: section.settings.map(fieldToBc),
        })),
    };
}

function arrayToBc(array: BuilderArray): object {
    const out: Record<string, unknown> = {
        type: 'array',
        label: array.label,
        id: array.id,
        defaultCount: array.defaultCount,
        entryLabel: array.entryLabel,
        schema: array.schema.map(tabToBc),
    };
    if (array.thumbnail !== undefined && array.thumbnail !== null && array.thumbnail !== '') {
        out.thumbnail = array.thumbnail;
    }
    return out;
}

function hiddenToBc(hidden: BuilderHidden): object {
    return {
        type: 'hidden',
        settings: hidden.settings
            .filter(setting => setting.id.trim())
            .map(setting => {
                const out: Record<string, unknown> = { id: setting.id };
                if (setting.default !== undefined) out.default = setting.default;
                return out;
            }),
    };
}

function fieldToBc(field: BuilderField): object {
    const out: Record<string, unknown> = {
        type: field.type,
        label: field.label,
        id: field.id,
    };
    if (field.default !== null && field.default !== undefined) {
        out.default = field.default;
    }
    const typeMeta = field.type === 'element'
        ? buildElementTypeMeta(field)
        : field.typeMeta;

    if (typeMeta) {
        const meta = { ...typeMeta };
        // Remove empty selectOptions arrays
        if (Array.isArray(meta.selectOptions) && meta.selectOptions.length === 0) {
            delete meta.selectOptions;
        }
        if (Object.keys(meta).length > 0) out.typeMeta = meta;
    }
    if (field.conditional && Object.keys(field.conditional).length > 0) {
        out.conditional = field.conditional;
    }
    return out;
}

function buildElementTypeMeta(field: BuilderField): BuilderField['typeMeta'] {
    const meta: BuilderField['typeMeta'] = { ...(field.typeMeta ?? {}) };
    const controls: Record<string, JsonValue> = { ...(field.elementControls?.extra ?? {}) };

    if (field.elementControls?.visibility) {
        controls.visibility = {
            ...(field.elementControls.visibility.extra ?? {}),
            default: field.elementControls.visibility.default,
        };
    }

    if (field.elementControls?.advanced) {
        const advanced: Record<string, JsonValue> = {
            ...(field.elementControls.advanced.extra ?? {}),
            settings: field.elementControls.advanced.settings.map(child => fieldToBc(child) as JsonValue),
        };
        if (field.elementControls.advanced.label?.trim()) {
            advanced.label = field.elementControls.advanced.label.trim();
        }
        controls.advanced = advanced;
    }

    if (Object.keys(controls).length > 0) {
        meta.controls = controls;
    } else {
        delete meta.controls;
    }

    return Object.keys(meta).length > 0 ? meta : undefined;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** All leaf field IDs across every tab/section — used for the variables hint panel. */
export function collectFieldIds(items: BuilderSchemaItem[]): TemplateVariable[] {
    return items.flatMap<TemplateVariable>(item => {
        if (item.type === 'hidden') {
            return item.settings.filter(setting => setting.id.trim()).map(setting => {
                const id = setting.id.trim();
                return {
                    _id: setting._id,
                    id,
                    label: id,
                    type: 'hidden',
                    display: `{{${id}}}`,
                    template: `{{${id}}}`,
                    scope: 'hidden' as const,
                };
            });
        }
        if (item.type === 'array') {
            const arrayId = item.id.trim();
            if (!arrayId) return [];

            const arrayVariable: TemplateVariable = {
                _id: item._id,
                id: arrayId,
                label: item.label,
                type: 'array',
                display: `{{#each ${arrayId}}}`,
                template: `{{#each ${arrayId}}}\n{{/each}}`,
                scope: 'array',
                arrayId,
                arrayLabel: item.label,
            };

            const arrayFields = collectTabFields(item.schema).map(field => ({
                _id: `${item._id}:${field._id}`,
                id: field.id.trim(),
                label: field.label,
                type: field.type,
                display: `{{#each ${arrayId}}} {{${field.id.trim()}}} {{/each}}`,
                template: `{{#each ${arrayId}}}\n  {{${field.id.trim()}}}\n{{/each}}`,
                scope: 'arrayField' as const,
                arrayId,
                arrayLabel: item.label,
            }));

            return [arrayVariable, ...arrayFields];
        }

        return collectTabFields([item]).map(field => {
            const id = field.id.trim();
            return {
                _id: field._id,
                id,
                label: field.label,
                type: field.type,
                display: `{{${id}}}`,
                template: `{{${id}}}`,
                scope: 'root' as const,
            };
        });
    });
}

export function collectTemplateVariablesFromSchema(schema: unknown): TemplateVariable[] {
    const items = fromBcSchema(schema);
    return items ? collectFieldIds(items) : [];
}

function collectTabFields(tabs: BuilderTab[]): BuilderField[] {
    return tabs
        .flatMap(tab => tab.sections.flatMap(section => section.settings))
        .flatMap(flattenFieldForVariables)
        .filter(field => field.id.trim());
}

function flattenFieldForVariables(field: BuilderField): BuilderField[] {
    const childFields = field.elementControls?.advanced?.settings ?? [];
    if (field.type === 'element' && childFields.length > 0) {
        return childFields.flatMap(flattenFieldForVariables);
    }
    return [field];
}

export function newTab(label = 'Tab'): BuilderTab {
    return { _id: uid(), type: 'tab', label, sections: [newSection()] };
}

export function newSection(label = 'Section'): BuilderSection {
    return { _id: uid(), label, settings: [] };
}

export function newArray(label = 'Items'): BuilderArray {
    return {
        _id: uid(),
        type: 'array',
        label,
        id: label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'items',
        defaultCount: 1,
        entryLabel: 'Item',
        schema: [newTab('Content')],
    };
}

export function newHidden(): BuilderHidden {
    return { _id: uid(), type: 'hidden', settings: [newHiddenSetting()] };
}

export function newHiddenSetting(): BuilderHiddenSetting {
    return { _id: uid(), id: '', default: '', defaultMode: 'string' };
}

/**
 * Returns a stable string key identifying a schema field location for scroll-to-focus.
 *
 * Used when clicking a variable reference in the HTML editor should highlight and
 * scroll to the corresponding field in the schema builder panel.
 */
export function getSchemaFocusKey(reference: Pick<TemplateSchemaReference, 'id' | 'scope' | 'arrayId'>) {
    if (reference.scope === 'array') return `array:${reference.id}`;
    if (reference.scope === 'arrayField') return `arrayField:${reference.arrayId ?? ''}:${reference.id}`;
    if (reference.scope === 'hidden') return `hidden:${reference.id}`;
    return `root:${reference.id}`;
}

/**
 * Finds the exact location of a schema reference within the builder item tree.
 *
 * Returns `focusKey` (for scroll targeting), `itemId` (the field's `_id`), and
 * optionally `rootTabId` (the enclosing tab's `_id`) so the schema builder can
 * expand the correct tab and highlight the correct field.
 *
 * Returns `null` when the reference cannot be located (e.g. the field was deleted).
 */
export function findSchemaFocusLocation(items: BuilderSchemaItem[], reference: TemplateSchemaReference): { focusKey: string; itemId: string; rootTabId?: string } | null {
    if (!reference.id) return null;

    if (reference.scope === 'array') {
        const array = items.find((item): item is BuilderArray => item.type === 'array' && item.id.trim() === reference.id);
        return array
            ? {
                focusKey: getSchemaFocusKey(reference),
                itemId: array._id,
            }
            : null;
    }

    if (reference.scope === 'hidden') {
        for (const item of items) {
            if (item.type !== 'hidden') continue;
            const setting = item.settings.find((candidate) => candidate.id.trim() === reference.id);
            if (!setting) continue;
            return {
                focusKey: getSchemaFocusKey(reference),
                itemId: setting._id,
            };
        }
        return null;
    }

    if (reference.scope === 'arrayField') {
        if (!reference.arrayId) return null;

        for (const item of items) {
            if (item.type !== 'array' || item.id.trim() !== reference.arrayId) continue;
            for (const tab of item.schema) {
                for (const section of tab.sections) {
                    const location = findFieldOrElementParent(section.settings, reference, item.id.trim());
                    if (location) return location;
                }
            }
        }

        return null;
    }

    for (const item of items) {
        if (item.type !== 'tab') continue;
        for (const section of item.sections) {
            const location = findFieldOrElementParent(section.settings, reference, undefined, item._id);
            if (location) return location;
        }
    }

    return null;
}

function findFieldOrElementParent(
    fields: BuilderField[],
    reference: TemplateSchemaReference,
    arrayId?: string,
    rootTabId?: string,
) {
    for (const field of fields) {
        const scope = reference.scope === 'arrayField' ? 'arrayField' : 'root';
        const fieldFocusKey = getSchemaFocusKey({ scope, id: field.id.trim(), arrayId });
        if (field.id.trim() === reference.id) {
            return {
                focusKey: fieldFocusKey,
                itemId: field._id,
                rootTabId,
            };
        }

        const child = field.elementControls?.advanced?.settings.find(candidate => candidate.id.trim() === reference.id);
        if (child) {
            return {
                focusKey: fieldFocusKey,
                itemId: field._id,
                rootTabId,
            };
        }
    }

    return null;
}

type RawField = {
    type: FieldType;
    id?: string;
    label?: string;
    default?: JsonValue;
    typeMeta?: BuilderField['typeMeta'];
    conditional?: BuilderField['conditional'];
};
type RawSection = { label?: string; settings?: RawField[] };
type RawTab = { type?: string; label?: string; sections?: RawSection[] };
type RawArray = {
    type: 'array';
    label?: string;
    id?: string;
    defaultCount?: number;
    entryLabel?: string;
    thumbnail?: JsonValue;
    schema?: RawTab[];
};
type RawHidden = {
    type: 'hidden';
    settings?: Array<{ id?: string; default?: JsonValue }>;
};
type RawSchemaItem = RawTab | RawArray | RawHidden;

function parseSchemaItem(item: RawSchemaItem, index: number): BuilderSchemaItem {
    if (item.type === 'array') return parseArray(item as RawArray, index);
    if (item.type === 'hidden') return parseHidden(item as RawHidden);
    return parseTab(item as RawTab, index);
}

function parseArray(array: RawArray, index: number): BuilderArray {
    return {
        _id: uid(),
        type: 'array',
        label: array.label ?? `Array ${index + 1}`,
        id: array.id ?? '',
        defaultCount: typeof array.defaultCount === 'number' ? array.defaultCount : 1,
        entryLabel: array.entryLabel ?? 'Item',
        thumbnail: array.thumbnail,
        schema: Array.isArray(array.schema) && array.schema.length > 0
            ? array.schema.map(parseTab)
            : [newTab('Content')],
    };
}

function parseHidden(hidden: RawHidden): BuilderHidden {
    return {
        _id: uid(),
        type: 'hidden',
        settings: (hidden.settings ?? []).map(setting => ({
            _id: uid(),
            id: setting.id ?? '',
            default: setting.default,
            defaultMode: typeof setting.default === 'string' || setting.default === undefined ? 'string' : 'json',
        })),
    };
}

function parseTab(tab: RawTab, index = 0): BuilderTab {
    return {
        _id: uid(),
        type: 'tab',
        label: tab.label ?? `Tab ${index + 1}`,
        sections: (tab.sections ?? []).map((section) => ({
            _id: uid(),
            label: section.label ?? 'Section',
            settings: (section.settings ?? []).map(parseField),
        })),
    };
}

function parseField(field: RawField): BuilderField {
    const parsed: BuilderField = {
        _id: uid(),
        type: field.type,
        id: field.id ?? '',
        label: field.label ?? field.id ?? '',
        default: field.default ?? null,
        typeMeta: field.typeMeta,
        conditional: field.conditional,
    };

    if (field.type === 'element') {
        const { typeMeta, elementControls } = parseElementTypeMeta(field.typeMeta);
        parsed.typeMeta = typeMeta;
        parsed.elementControls = elementControls;
    }

    return parsed;
}

function parseElementTypeMeta(typeMeta: BuilderField['typeMeta']) {
    const nextTypeMeta = { ...(typeMeta ?? {}) };
    const controls = isRecord(nextTypeMeta.controls) ? nextTypeMeta.controls : undefined;
    delete nextTypeMeta.controls;

    const elementControls: BuilderField['elementControls'] = {};

    if (controls) {
        const { visibility, advanced, ...extraControls } = controls;
        if (isRecord(visibility)) {
            const { default: visibilityDefault, ...extraVisibility } = visibility;
            elementControls.visibility = {
                default: visibilityDefault === 'hide' ? 'hide' : 'show',
                extra: jsonRecord(extraVisibility),
            };
        }

        if (isRecord(advanced)) {
            const { label, settings, ...extraAdvanced } = advanced;
            elementControls.advanced = {
                label: typeof label === 'string' ? label : undefined,
                settings: Array.isArray(settings) ? (settings as RawField[]).map(parseField) : [],
                extra: jsonRecord(extraAdvanced),
            };
        }

        elementControls.extra = jsonRecord(extraControls);
    }

    return {
        typeMeta: Object.keys(nextTypeMeta).length > 0 ? nextTypeMeta : undefined,
        elementControls: Object.keys(elementControls).length > 0 ? elementControls : undefined,
    };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function jsonRecord(value: Record<string, unknown>): Record<string, JsonValue> | undefined {
    const entries = Object.entries(value).filter((entry): entry is [string, JsonValue] => isJsonValue(entry[1]));
    return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

function isJsonValue(value: unknown): value is JsonValue {
    if (value === null) return true;
    if (['string', 'number', 'boolean'].includes(typeof value)) return true;
    if (Array.isArray(value)) return value.every(isJsonValue);
    if (isRecord(value)) return Object.values(value).every(isJsonValue);
    return false;
}
