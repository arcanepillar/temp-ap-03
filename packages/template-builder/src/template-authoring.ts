/**
 * @module template-authoring
 * Template validation, preview generation, and schema analysis utilities.
 *
 * This module powers the template authoring editor in the Widgets app:
 * - `validateTemplateAuthoringInput` checks the template for schema/Handlebars issues.
 * - `buildTemplatePreviewDocument` generates a full HTML document with mock data injected.
 * - `collectTemplateVariablesFromSchema` extracts autocomplete-ready variable definitions.
 * - `getTemplateEditorDiagnostics` converts validation issues into CodeMirror lint diagnostics.
 *
 * The BigCommerce widget schema format uses tabs → sections → settings at the top level,
 * with `array` type entries that contain a nested `schema` for per-item fields.
 * `collectSchemaIdEntries` recursively flattens this hierarchy into a flat entry list
 * used by both validation and the autocomplete engine.
 */

/** Which scope a template variable lives in — used to determine Handlebars usage patterns. */
export type TemplateVariableScope = 'root' | 'hidden' | 'array' | 'arrayField';

/** Which code editor panel an issue or diagnostic belongs to. */
export type TemplateIssueEditor = 'html' | 'css' | 'js' | 'query';

export interface TemplateSchemaReference {
    id: string;
    label: string;
    scope: TemplateVariableScope;
    arrayId?: string;
    arrayLabel?: string;
    path?: string;
}

export interface TemplateVariable extends TemplateSchemaReference {
    _id: string;
    type: string;
    display: string;
    template: string;
}

export interface TemplateSchemaFocusRequest extends TemplateSchemaReference {
    requestKey: number;
}

export interface TemplateAuthoringInput {
    name?: string | null;
    templateHtml: string;
    templateCss?: string | null;
    templateJs?: string | null;
    storefrontApiQuery?: string | null;
    schema?: unknown;
}

export interface TemplateValidationIssue {
    code: string;
    message: string;
    editor?: TemplateIssueEditor;
    from?: number;
    to?: number;
    schemaReference?: TemplateSchemaReference;
}

export interface TemplateValidationReport {
    errors: TemplateValidationIssue[];
    warnings: TemplateValidationIssue[];
}

interface SchemaIdEntry {
    key: string;
    id: string;
    label: string;
    type: string;
    scope: TemplateVariableScope;
    path: string;
    arrayId?: string;
    arrayLabel?: string;
    defaultValue?: unknown;
}

interface TemplateUsage {
    rootIds: Set<string>;
    arrayIds: Set<string>;
    arrayFieldIds: Map<string, Set<string>>;
    unknownIds: Set<string>;
    arrayLoopRanges: Map<string, Array<{ from: number; to: number }>>;
    unknownRanges: Array<{ id: string; from: number; to: number }>;
}

export interface TemplateEditorDiagnostic {
    from: number;
    to: number;
    severity: 'error' | 'warning';
    message: string;
    source?: string;
}

export interface TemplateEditorDiagnostics {
    html: TemplateEditorDiagnostic[];
    css: TemplateEditorDiagnostic[];
    js: TemplateEditorDiagnostic[];
    query: TemplateEditorDiagnostic[];
}

/** Valid BigCommerce schema `id` pattern: starts with letter/underscore, alphanumeric + underscore only. */
const IDENTIFIER_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Maximum combined HTML+CSS+JS size in bytes. BC widget templates are stored in a VARCHAR column. */
const MAX_TEMPLATE_BYTES = 256 * 1024;

/** Maximum Storefront API GraphQL query size in bytes. */
const MAX_QUERY_BYTES = 32 * 1024;

/**
 * Validates a template authoring input and returns errors and warnings.
 *
 * Runs these checks in order:
 * 1. HTML is non-empty.
 * 2. Combined HTML+CSS+JS is within the byte limit.
 * 3. Query is within its byte limit.
 * 4. CSS/JS do not contain `<style>` / `<script>` wrapper tags (editor wraps automatically).
 * 5. Schema IDs are valid identifiers and have no duplicates.
 * 6. Handlebars blocks (`{{#each}}`, `{{#if}}`, `{{#unless}}`) are balanced.
 * 7. Array loops and variable references in HTML match declared schema IDs.
 * 8. Schema IDs declared but never used in HTML are reported as warnings.
 *
 * Returns both `errors` (block saving) and `warnings` (advisory) so the UI
 * can surface the right severity indicator in each editor panel.
 */
export function validateTemplateAuthoringInput(input: TemplateAuthoringInput): TemplateValidationReport {
    const errors: TemplateValidationIssue[] = [];
    const warnings: TemplateValidationIssue[] = [];
    const html = input.templateHtml ?? '';
    const css = input.templateCss ?? '';
    const js = input.templateJs ?? '';
    const query = input.storefrontApiQuery ?? '';
    const entries = collectSchemaIdEntries(input.schema);
    const variables = variablesFromEntries(entries);
    const knownRootIds = new Set(variables.filter(v => v.scope === 'root' || v.scope === 'hidden').map(v => v.id));
    const knownArrayIds = new Set(variables.filter(v => v.scope === 'array').map(v => v.id));
    const knownArrayFields = new Map<string, Set<string>>();

    for (const variable of variables) {
        if (variable.scope !== 'arrayField' || !variable.arrayId) continue;
        const fields = knownArrayFields.get(variable.arrayId) ?? new Set<string>();
        fields.add(variable.id);
        knownArrayFields.set(variable.arrayId, fields);
    }

    if (!html.trim()) {
        errors.push({ code: 'missing-html', message: 'Template HTML is required.' });
    }

    const templateBytes = byteLength([html, css, js].join('\n'));
    if (templateBytes > MAX_TEMPLATE_BYTES) {
        errors.push({
            code: 'template-too-large',
            message: `HTML, CSS, and JS must be ${formatBytes(MAX_TEMPLATE_BYTES)} or smaller.`,
        });
    }

    if (byteLength(query) > MAX_QUERY_BYTES) {
        errors.push({
            code: 'query-too-large',
            message: `Storefront API Query must be ${formatBytes(MAX_QUERY_BYTES)} or smaller.`,
            editor: 'query',
            from: 0,
            to: Math.max(query.length, 1),
        });
    }

    const cssWrapperRange = findFirstMatchRange(css, /<\/?style\b/i);
    if (cssWrapperRange) {
        warnings.push({
            code: 'css-wrapper-tag',
            message: 'CSS should not include <style> tags. The editor wraps CSS automatically.',
            editor: 'css',
            ...cssWrapperRange,
        });
    }

    const jsWrapperRange = findFirstMatchRange(js, /<\/?script\b/i);
    if (jsWrapperRange) {
        warnings.push({
            code: 'js-wrapper-tag',
            message: 'JavaScript should not include <script> tags. The editor wraps JS automatically.',
            editor: 'js',
            ...jsWrapperRange,
        });
    }

    for (const entry of entries) {
        if (!entry.id) {
            errors.push({ code: 'empty-schema-id', message: `${entry.path} is missing an id.` });
            continue;
        }
        if (!IDENTIFIER_RE.test(entry.id)) {
            errors.push({
                code: 'invalid-schema-id',
                message: `${entry.path} id "${entry.id}" must start with a letter or underscore and contain only letters, numbers, and underscores.`,
                schemaReference: schemaReferenceFromEntry(entry),
            });
        }
    }

    const entriesById = groupBy(entries.filter(entry => entry.id), entry => entry.id);
    for (const [id, grouped] of entriesById) {
        if (grouped.length > 1) {
            const paths = grouped.map(entry => entry.path).join(', ');
            errors.push({ code: 'duplicate-schema-id', message: `Schema id "${id}" is used more than once (${paths}).` });
        }
    }

    const blockErrors = validateHandlebarsBlocks(html);
    errors.push(...blockErrors);

    const usage = analyzeTemplateUsage(html, knownRootIds, knownArrayIds, knownArrayFields);
    for (const arrayId of usage.arrayIds) {
        if (!knownArrayIds.has(arrayId)) {
            const range = usage.arrayLoopRanges.get(arrayId)?.[0];
            warnings.push({
                code: 'unknown-array',
                message: `Array loop "${arrayId}" is used in HTML but is not defined in schema.`,
                editor: range ? 'html' : undefined,
                from: range?.from,
                to: range?.to,
            });
        }
    }
    const seenUnknownIds = new Set<string>();
    for (const range of usage.unknownRanges) {
        if (seenUnknownIds.has(range.id)) continue;
        seenUnknownIds.add(range.id);
        warnings.push({
            code: 'unknown-variable',
            message: `Variable "${range.id}" is used in HTML but is not defined in schema.`,
            editor: 'html',
            from: range.from,
            to: range.to,
        });
    }

    for (const variable of variables) {
        if (variable.scope === 'array') {
            if (!usage.arrayIds.has(variable.id)) {
                warnings.push({
                    code: 'unused-array',
                    message: `Array "${variable.id}" exists in schema but is not used in HTML.`,
                    schemaReference: variable,
                });
            }
            continue;
        }
        if (variable.scope === 'arrayField' && variable.arrayId) {
            if (!usage.arrayFieldIds.get(variable.arrayId)?.has(variable.id)) {
                warnings.push({
                    code: 'unused-array-field',
                    message: `Array field "${variable.arrayId}.${variable.id}" exists in schema but is not used in HTML.`,
                    schemaReference: variable,
                });
            }
            continue;
        }
        if (!usage.rootIds.has(variable.id)) {
            warnings.push({
                code: 'unused-variable',
                message: `Variable "${variable.id}" exists in schema but is not used in HTML.`,
                schemaReference: variable,
            });
        }
    }

    return { errors, warnings };
}

/**
 * Converts a `TemplateValidationReport` into per-editor CodeMirror `Diagnostic` arrays.
 *
 * Only issues with both `from` and `to` offsets are included — issues that
 * reference the entire document (e.g. "missing HTML") are handled by the UI
 * outside the CodeMirror editor and are deliberately excluded here.
 */
export function getTemplateEditorDiagnostics(report: TemplateValidationReport): TemplateEditorDiagnostics {
    return {
        html: issuesToDiagnostics(report, 'html'),
        css: issuesToDiagnostics(report, 'css'),
        js: issuesToDiagnostics(report, 'js'),
        query: issuesToDiagnostics(report, 'query'),
    };
}

/**
 * Extracts all Handlebars-usable variables from a BC widget schema.
 *
 * Returns `TemplateVariable` objects with ready-made `display` and `template`
 * strings for use in the CodeMirror autocomplete popup. Array variables get
 * an `{{#each}}` template; array field variables get a nested `{{#each}}` template.
 */
export function collectTemplateVariablesFromSchema(schema: unknown): TemplateVariable[] {
    return variablesFromEntries(collectSchemaIdEntries(schema));
}

/**
 * Builds a full HTML document with mock schema data injected into the template.
 *
 * The preview is rendered inside a sandboxed `<iframe>` in the editor UI.
 * The Content-Security-Policy in the document head restricts the preview to
 * inline styles/scripts and HTTPS images only — no external script loading.
 *
 * Mock data is generated from schema `default` values where present, falling
 * back to type-based placeholders (e.g. `true` for boolean, numbered strings
 * for text fields). Arrays are stubbed with two items so `{{#each}}` loops
 * render visibly in the preview.
 */
export function buildTemplatePreviewDocument(input: TemplateAuthoringInput) {
    const data = buildMockTemplateData(input.schema);
    const body = renderHandlebarsPreview(input.templateHtml, data);
    const css = input.templateCss?.trim() ?? '';
    const js = input.templateJs?.trim() ?? '';

    return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline';" />
<style>
html, body { margin: 0; min-height: 100%; background: #fff; color: #111827; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
body { padding: 16px; }
${css}
</style>
</head>
<body>
${body}
${js ? `<script>\n${js}\n</script>` : ''}
</body>
</html>`;
}

/**
 * Returns a list of fields that changed between two template authoring inputs.
 *
 * Used in the save confirmation dialog to give authors a human-readable diff
 * summary (e.g. "HTML: 45 → 52 lines") before they commit a version bump.
 * Returns an empty array when `previous` is `null` (i.e. creating a new template).
 */
export function getTemplateChangeSummary(
    previous: TemplateAuthoringInput | null | undefined,
    current: TemplateAuthoringInput,
) {
    if (!previous) return [];

    const fields: Array<{ key: keyof TemplateAuthoringInput; label: string }> = [
        { key: 'name', label: 'Name' },
        { key: 'templateHtml', label: 'HTML' },
        { key: 'templateCss', label: 'CSS' },
        { key: 'templateJs', label: 'JS' },
        { key: 'storefrontApiQuery', label: 'Storefront API Query' },
        { key: 'schema', label: 'Schema' },
    ];

    return fields
        .map(({ key, label }) => {
            const before = normalizeComparable(previous[key]);
            const after = normalizeComparable(current[key]);
            if (before === after) return null;
            return {
                key,
                label,
                beforeLines: countLines(before),
                afterLines: countLines(after),
            };
        })
        .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
}

/**
 * Recursively flattens a BC widget schema into a list of `SchemaIdEntry` objects.
 *
 * The BC schema structure is: `[tab | array]` at the top level, where each tab has
 * `sections[]` containing `settings[]`. Array entries have a nested `schema` with
 * the same structure for per-item fields. `element` type settings have additional
 * child settings inside `typeMeta.controls.advanced.settings`.
 *
 * `hidden` type entries at the top level are a special case — they define variables
 * that exist in the data context but are not shown in the BC admin widget editor.
 */
function collectSchemaIdEntries(schema: unknown): SchemaIdEntry[] {
    if (!Array.isArray(schema)) return [];

    return schema.flatMap((item, index) => {
        if (!isRecord(item)) return [];
        if (item.type === 'hidden') {
            const settings = Array.isArray(item.settings) ? item.settings : [];
            return settings.filter(isRecord).map((setting, settingIndex) => {
                const id = stringValue(setting.id);
                return {
                    key: `hidden:${settingIndex}:${id}`,
                    id,
                    label: id || `Hidden ${settingIndex + 1}`,
                    type: 'hidden',
                    scope: 'hidden' as const,
                    path: `hidden setting ${settingIndex + 1}`,
                    defaultValue: setting.default,
                };
            });
        }

        if (item.type === 'array') {
            const arrayId = stringValue(item.id);
            const arrayLabel = stringValue(item.label) || `Array ${index + 1}`;
            const entries: SchemaIdEntry[] = [{
                key: `array:${index}:${arrayId}`,
                id: arrayId,
                label: arrayLabel,
                type: 'array',
                scope: 'array',
                path: `array "${arrayLabel}"`,
                arrayId,
                arrayLabel,
            }];
            const tabs = Array.isArray(item.schema) ? item.schema : [];
            entries.push(...collectTabEntries(tabs, 'arrayField', `array "${arrayLabel}"`, arrayId, arrayLabel));
            return entries;
        }

        return collectTabEntries([item], 'root', `tab ${index + 1}`);
    });
}

function collectTabEntries(
    tabs: unknown[],
    scope: 'root' | 'arrayField',
    prefix: string,
    arrayId?: string,
    arrayLabel?: string,
): SchemaIdEntry[] {
    return tabs.filter(isRecord).flatMap((tab, tabIndex) => {
        const sections = Array.isArray(tab.sections) ? tab.sections : [];
        return sections.filter(isRecord).flatMap((section, sectionIndex) => {
            const settings = Array.isArray(section.settings) ? section.settings : [];
            return settings.filter(isRecord).flatMap((field, fieldIndex) => collectFieldEntries({
                field,
                keyPrefix: `${scope}:${arrayId ?? 'root'}:${tabIndex}:${sectionIndex}:${fieldIndex}`,
                scope,
                pathPrefix: `${prefix}, section ${sectionIndex + 1}`,
                fallbackLabel: `Field ${fieldIndex + 1}`,
                arrayId,
                arrayLabel,
            }));
        });
    });
}

function collectFieldEntries({
    field,
    keyPrefix,
    scope,
    pathPrefix,
    fallbackLabel,
    arrayId,
    arrayLabel,
}: {
    field: Record<string, unknown>;
    keyPrefix: string;
    scope: 'root' | 'arrayField';
    pathPrefix: string;
    fallbackLabel: string;
    arrayId?: string;
    arrayLabel?: string;
}): SchemaIdEntry[] {
    const id = stringValue(field.id);
    const label = stringValue(field.label) || id || fallbackLabel;
    const childSettings = getElementAdvancedSettings(field);

    if (stringValue(field.type) === 'element' && childSettings.length > 0) {
        return childSettings.filter(isRecord).flatMap((child, childIndex) => collectFieldEntries({
            field: child,
            keyPrefix: `${keyPrefix}:element:${id || label}:${childIndex}`,
            scope,
            pathPrefix: `${pathPrefix}, element "${label}"`,
            fallbackLabel: `Child ${childIndex + 1}`,
            arrayId,
            arrayLabel,
        }));
    }

    return [{
        key: `${keyPrefix}:${id}`,
        id,
        label,
        type: stringValue(field.type) || 'field',
        scope,
        path: `${pathPrefix}, field "${label}"`,
        arrayId,
        arrayLabel,
        defaultValue: field.default,
    }];
}

function getElementAdvancedSettings(field: Record<string, unknown>) {
    const typeMeta = isRecord(field.typeMeta) ? field.typeMeta : {};
    const controls = isRecord(typeMeta.controls) ? typeMeta.controls : {};
    const advanced = isRecord(controls.advanced) ? controls.advanced : {};
    return Array.isArray(advanced.settings) ? advanced.settings : [];
}

function variablesFromEntries(entries: SchemaIdEntry[]): TemplateVariable[] {
    return entries
        .filter(entry => entry.id)
        .map(entry => {
            if (entry.scope === 'array') {
            return {
                _id: entry.key,
                id: entry.id,
                label: entry.label,
                type: entry.type,
                display: `{{#each ${entry.id}}}`,
                template: `{{#each ${entry.id}}}\n{{/each}}`,
                scope: entry.scope,
                arrayId: entry.id,
                arrayLabel: entry.label,
                path: entry.path,
            };
        }

            if (entry.scope === 'arrayField' && entry.arrayId) {
                return {
                    _id: entry.key,
                    id: entry.id,
                    label: entry.label,
                    type: entry.type,
                    display: `{{#each ${entry.arrayId}}} {{${entry.id}}} {{/each}}`,
                template: `{{#each ${entry.arrayId}}}\n  {{${entry.id}}}\n{{/each}}`,
                scope: entry.scope,
                arrayId: entry.arrayId,
                arrayLabel: entry.arrayLabel,
                path: entry.path,
            };
        }

            return {
                _id: entry.key,
                id: entry.id,
                label: entry.label,
                type: entry.type,
                display: `{{${entry.id}}}`,
                template: `{{${entry.id}}}`,
                scope: entry.scope,
                path: entry.path,
            };
        });
}

function schemaReferenceFromEntry(entry: SchemaIdEntry): TemplateSchemaReference | undefined {
    if (!entry.id) return undefined;

    return {
        id: entry.id,
        label: entry.label,
        scope: entry.scope,
        arrayId: entry.arrayId,
        arrayLabel: entry.arrayLabel,
        path: entry.path,
    };
}

/**
 * Validates that all Handlebars block tags in the template are balanced.
 *
 * Uses a simple stack to track open `{{#each}}`, `{{#if}}`, and `{{#unless}}`
 * blocks and reports mismatches and unclosed tags as errors. Triple-stash
 * (`{{{...}}}`) tags are handled by the regex but do not contain block markers
 * so they pass through without affecting the stack.
 */
function validateHandlebarsBlocks(template: string): TemplateValidationIssue[] {
    const errors: TemplateValidationIssue[] = [];
    const stack: Array<{ name: string; from: number; to: number }> = [];
    const tagRe = /{{{?\s*([#/])?\s*([A-Za-z_][A-Za-z0-9_.-]*)[^}]*}?}}/g;
    let match: RegExpExecArray | null;

    while ((match = tagRe.exec(template))) {
        const marker = match[1];
        const name = match[2];
        const from = match.index;
        const to = match.index + match[0].length;
        if (marker === '#' && ['each', 'if', 'unless'].includes(name)) {
            stack.push({ name, from, to });
        }
        if (marker === '/' && ['each', 'if', 'unless'].includes(name)) {
            const opener = stack.pop();
            if (!opener) {
                errors.push({
                    code: 'unexpected-handlebars-close',
                    message: `Unexpected closing block "{{/${name}}}".`,
                    editor: 'html',
                    from,
                    to,
                });
            } else if (opener.name !== name) {
                errors.push({
                    code: 'mismatched-handlebars-block',
                    message: `Mismatched Handlebars block "{{#${opener.name}}}" closed by "{{/${name}}}".`,
                    editor: 'html',
                    from,
                    to,
                });
            }
        }
    }

    for (const opener of stack.reverse()) {
        errors.push({
            code: 'unclosed-handlebars-block',
            message: `Missing closing block for "{{#${opener.name}}}".`,
            editor: 'html',
            from: opener.from,
            to: opener.to,
        });
    }

    return errors;
}

/**
 * Scans the template HTML for all Handlebars variable and array references.
 *
 * Maintains a stack of the current `{{#each}}` context to correctly classify
 * references as root-scope or array-field-scope. References starting with `../`
 * escape the current array scope and look up root-level variables.
 *
 * Returns structured sets and maps so callers can efficiently check which
 * declared schema IDs were used and which used IDs are not in the schema.
 */
function analyzeTemplateUsage(
    template: string,
    rootIds: Set<string>,
    arrayIds: Set<string>,
    arrayFields: Map<string, Set<string>>,
): TemplateUsage {
    const usage: TemplateUsage = {
        rootIds: new Set(),
        arrayIds: new Set(),
        arrayFieldIds: new Map(),
        unknownIds: new Set(),
        arrayLoopRanges: new Map(),
        unknownRanges: [],
    };
    const stack: string[] = [];
    const tagRe = /{{{?\s*([^{}]+?)\s*}?}}/g;
    let match: RegExpExecArray | null;

    while ((match = tagRe.exec(template))) {
        const content = match[1].trim();
        if (!content || content.startsWith('!') || content === 'else') continue;

        const eachMatch = content.match(/^#each\s+([A-Za-z_][A-Za-z0-9_]*)\b/);
        if (eachMatch) {
            const arrayId = eachMatch[1];
            stack.push(arrayId);
            usage.arrayIds.add(arrayId);
            const range = getReferenceRange(match, arrayId);
            const ranges = usage.arrayLoopRanges.get(arrayId) ?? [];
            ranges.push(range);
            usage.arrayLoopRanges.set(arrayId, ranges);
            continue;
        }

        if (content.startsWith('#if ') || content.startsWith('#unless ')) {
            const condition = content.replace(/^#(?:if|unless)\s+/, '').trim().split(/\s+/)[0];
            const range = getReferenceRange(match, condition);
            recordReference(condition, stack.at(-1), rootIds, arrayIds, arrayFields, usage, range);
            continue;
        }

        if (content.startsWith('/each')) {
            stack.pop();
            continue;
        }

        if (content.startsWith('/') || content.startsWith('>')) continue;

        const candidate = content.split(/\s+/)[0];
        const range = getReferenceRange(match, candidate);
        recordReference(candidate, stack.at(-1), rootIds, arrayIds, arrayFields, usage, range);
    }

    return usage;
}

function recordReference(
    rawReference: string,
    activeArrayId: string | undefined,
    rootIds: Set<string>,
    arrayIds: Set<string>,
    arrayFields: Map<string, Set<string>>,
    usage: TemplateUsage,
    range: { from: number; to: number },
) {
    const reference = rawReference.replace(/^this\./, '').replace(/^\.\//, '').trim();
    if (!reference || reference === 'this' || reference.startsWith('@')) return;

    if (reference.startsWith('../')) {
        const rootId = reference.replace(/^\.\.\//, '').split('.')[0];
        if (rootIds.has(rootId)) usage.rootIds.add(rootId);
        else {
            usage.unknownIds.add(reference);
            usage.unknownRanges.push({ id: reference, ...range });
        }
        return;
    }

    const id = reference.split('.')[0];
    if (!IDENTIFIER_RE.test(id)) return;

    if (activeArrayId && arrayFields.get(activeArrayId)?.has(id)) {
        const used = usage.arrayFieldIds.get(activeArrayId) ?? new Set<string>();
        used.add(id);
        usage.arrayFieldIds.set(activeArrayId, used);
        return;
    }

    if (rootIds.has(id)) {
        usage.rootIds.add(id);
        return;
    }

    if (arrayIds.has(id)) {
        usage.arrayIds.add(id);
        return;
    }

    usage.unknownIds.add(id);
    usage.unknownRanges.push({ id, ...range });
}

/**
 * Generates mock template data from the schema for preview rendering.
 *
 * Arrays are stubbed with two items so `{{#each}}` loops produce visible
 * repeating output. Per-item field values are generated by `mockValueForEntry`
 * using default values where defined, falling back to type-based placeholders.
 * Two passes are needed: one for root/array IDs, then one for array field IDs
 * (which reference arrays populated in the first pass).
 */
function buildMockTemplateData(schema: unknown) {
    const root: Record<string, unknown> = {};
    const arrays: Record<string, Array<Record<string, unknown>>> = {};
    const entries = collectSchemaIdEntries(schema);

    for (const entry of entries) {
        if (!entry.id) continue;
        if (entry.scope === 'root' || entry.scope === 'hidden') {
            root[entry.id] = mockValueForEntry(entry);
        }
        if (entry.scope === 'array') {
            arrays[entry.id] = arrays[entry.id] ?? [{}, {}];
            root[entry.id] = arrays[entry.id];
        }
    }

    for (const entry of entries) {
        if (entry.scope !== 'arrayField' || !entry.arrayId) continue;
        const items = arrays[entry.arrayId] ?? [{}, {}];
        items.forEach((item, index) => {
            item[entry.id] = mockValueForEntry(entry, index);
        });
        arrays[entry.arrayId] = items;
        root[entry.arrayId] = items;
    }

    return root;
}

/**
 * Renders a Handlebars template with mock data without loading the full Handlebars runtime.
 *
 * Handles `{{#each}}`, `{{#if}}`, `{{#unless}}`, and `{{else}}` blocks via regex-based
 * substitution. This is intentionally a subset of Handlebars — complex helpers and
 * partials are not supported, which is fine because BC widget templates only use these
 * basic constructs.
 *
 * `currentItem` is the current array item context when called recursively inside
 * an `{{#each}}` block — used to resolve field references without a `../` prefix.
 *
 * All output values are HTML-escaped to prevent XSS in the preview iframe.
 */
function renderHandlebarsPreview(
    template: string,
    data: Record<string, unknown>,
    currentItem?: Record<string, unknown>,
): string {
    let rendered: string = template.replace(/{{#each\s+([A-Za-z_][A-Za-z0-9_]*)\s*}}([\s\S]*?){{\/each}}/g, (_match: string, arrayId: string, inner: string) => {
        const items = data[arrayId];
        if (!Array.isArray(items)) return '';
        return items.map(item => renderHandlebarsPreview(inner, data, isRecord(item) ? item as Record<string, unknown> : {})).join('');
    });

    rendered = rendered.replace(/{{#if\s+([A-Za-z_][A-Za-z0-9_./]*)\s*}}([\s\S]*?){{\/if}}/g, (_match: string, id: string, inner: string) => {
        const [truthyBranch, falsyBranch] = splitPreviewElseBranch(inner);
        const branch = resolvePreviewValue(id, data, currentItem) ? truthyBranch : falsyBranch;
        return renderHandlebarsPreview(branch, data, currentItem);
    });

    rendered = rendered.replace(/{{#unless\s+([A-Za-z_][A-Za-z0-9_./]*)\s*}}([\s\S]*?){{\/unless}}/g, (_match: string, id: string, inner: string) => {
        const [falsyBranch, truthyBranch] = splitPreviewElseBranch(inner);
        const branch = !resolvePreviewValue(id, data, currentItem) ? falsyBranch : truthyBranch;
        return renderHandlebarsPreview(branch, data, currentItem);
    });

    return rendered.replace(/{{{?\s*([A-Za-z_][A-Za-z0-9_./]*)\s*}?}}/g, (_match: string, id: string) => (
        escapeHtml(String(resolvePreviewValue(id, data, currentItem) ?? ''))
    ));
}

/**
 * Splits an `{{#if}}`/`{{#unless}}` inner block at the `{{else}}` boundary.
 *
 * Maintains a nesting stack to handle nested `{{#if}}` / `{{#unless}}` / `{{#each}}`
 * blocks correctly — only a `{{else}}` at depth 0 is treated as the branch separator.
 * Returns `[truthy, falsy]` branches; `falsy` is empty string when there is no `{{else}}`.
 */
function splitPreviewElseBranch(inner: string): [string, string] {
    const stack: string[] = [];
    const tagRe = /{{\s*else\s*}}|{{{?\s*([#/])?\s*([A-Za-z_][A-Za-z0-9_.-]*)[^}]*}?}}/g;
    let match: RegExpExecArray | null;

    while ((match = tagRe.exec(inner))) {
        const token = match[0];
        const marker = match[1];
        const name = match[2];

        if (token === '{{else}}' && stack.length === 0) {
            return [
                inner.slice(0, match.index),
                inner.slice(match.index + token.length),
            ];
        }

        if (!name || !['if', 'unless', 'each'].includes(name)) continue;

        if (marker === '#') {
            stack.push(name);
            continue;
        }

        if (marker === '/') {
            const current = stack.at(-1);
            if (current === name) {
                stack.pop();
                continue;
            }

            const matchingIndex = stack.lastIndexOf(name);
            if (matchingIndex >= 0) {
                stack.splice(matchingIndex, 1);
            }
        }
    }

    return [inner, ''];
}

function resolvePreviewValue(id: string, data: Record<string, unknown>, currentItem?: Record<string, unknown>) {
    if (id.startsWith('../')) return getPathValue(data, id.replace(/^\.\.\//, ''));
    if (currentItem && id in currentItem) return getPathValue(currentItem, id);
    return getPathValue(data, id);
}

function getPathValue(source: Record<string, unknown>, path: string) {
    return path.split('.').reduce<unknown>((value, part) => (
        isRecord(value) ? value[part] : undefined
    ), source);
}

function mockValueForEntry(entry: SchemaIdEntry, index = 0) {
    if (entry.defaultValue !== undefined && entry.defaultValue !== null) return entry.defaultValue;
    if (entry.type === 'boolean') return true;
    if (entry.type === 'number' || entry.type === 'range') return index + 1;
    if (entry.type === 'color') return '#1d4ed8';
    if (entry.type === 'imageManager' || entry.type === 'productImage') {
        return {
            alt: `${entry.label} preview`,
            src: 'https://placehold.co/640x360?text=Preview',
        };
    }
    return `${entry.label || entry.id} ${index + 1}`;
}

function normalizeComparable(value: unknown) {
    if (value === undefined || value === null) return '';
    if (typeof value === 'string') return value;
    return JSON.stringify(value, null, 2);
}

function countLines(value: string) {
    if (!value) return 0;
    return value.split('\n').length;
}

function byteLength(value: string) {
    return new TextEncoder().encode(value).length;
}

function formatBytes(value: number) {
    return `${Math.round(value / 1024)} KB`;
}

function issuesToDiagnostics(report: TemplateValidationReport, editor: TemplateIssueEditor): TemplateEditorDiagnostic[] {
    return [...report.errors, ...report.warnings]
        .filter((issue) => issue.editor === editor && typeof issue.from === 'number' && typeof issue.to === 'number')
        .map((issue) => ({
            from: issue.from ?? 0,
            to: Math.max(issue.to ?? issue.from ?? 0, (issue.from ?? 0) + 1),
            severity: report.errors.includes(issue) ? 'error' : 'warning',
            message: issue.message,
            source: 'Template checks',
        }));
}

function getReferenceRange(match: RegExpExecArray, reference: string) {
    const tag = match[0] ?? '';
    const tagStart = match.index ?? 0;
    const relativeIndex = Math.max(tag.indexOf(reference), 0);
    return {
        from: tagStart + relativeIndex,
        to: tagStart + relativeIndex + Math.max(reference.length, 1),
    };
}

function findFirstMatchRange(value: string, pattern: RegExp) {
    const match = value.match(pattern);
    if (!match || match.index === undefined) return null;
    return {
        from: match.index,
        to: match.index + Math.max(match[0].length, 1),
    };
}

function stringValue(value: unknown) {
    return typeof value === 'string' ? value.trim() : '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function groupBy<T>(items: T[], getKey: (item: T) => string) {
    return items.reduce<Map<string, T[]>>((map, item) => {
        const key = getKey(item);
        const group = map.get(key) ?? [];
        group.push(item);
        map.set(key, group);
        return map;
    }, new Map());
}

function escapeHtml(value: string) {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
