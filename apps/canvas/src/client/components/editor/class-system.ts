/**
 * @module client/components/editor/class-system
 * Small persistence layer for Canvas visual classes.
 *
 * GrapesJS stores selector names and CSS rules, but it does not know the
 * merchant-friendly labels we want to show in the UI. Canvas keeps that
 * metadata in the saved project JSON under `canvasClasses` so revision
 * snapshots and autosave drafts can restore the same labels.
 */
import type { Component, Editor as GrapesEditor } from 'grapesjs';

export interface CanvasClassDefinition {
    id: string;
    label: string;
    createdAt: string;
    source?: 'project' | 'store';
    updatedAt?: string;
    cssRules?: unknown[];
}

const CLASS_META_KEY = '__canvasClassDefinitions';
const GENERATED_CLASS_PREFIX = 'ap-c-';

/** Friendly labels for the auto-generated class attached to newly styled components. */
const COMPONENT_LABELS: Record<string, string> = {
    text: 'Text',
    link: 'Link',
    image: 'Image',
    video: 'Video',
    button: 'Button',
    section: 'Section',
    heading: 'Heading',
    paragraph: 'Paragraph',
};

/** Returns true when a class name is owned by the Canvas class system. */
export function isCanvasClassName(className: string): boolean {
    return className.startsWith(GENERATED_CLASS_PREFIX);
}

/** Reads class definitions stored on the live GrapesJS editor instance. */
export function getCanvasClasses(editor: GrapesEditor): CanvasClassDefinition[] {
    const model = editor.getModel() as unknown as {
        get(key: string): CanvasClassDefinition[] | undefined;
    };
    return model.get(CLASS_META_KEY) ?? [];
}

/** Replaces the editor's class metadata with a normalized unique list. */
export function setCanvasClasses(
    editor: GrapesEditor,
    classes: CanvasClassDefinition[],
): void {
    const unique = new Map<string, CanvasClassDefinition>();
    for (const cls of classes) {
        if (!isCanvasClassName(cls.id)) continue;
        unique.set(cls.id, cls);
    }

    const model = editor.getModel() as unknown as {
        set(key: string, value: CanvasClassDefinition[]): void;
    };
    model.set(CLASS_META_KEY, [...unique.values()]);
}

/** Adds one friendly class definition to editor metadata if it does not exist. */
export function addCanvasClass(
    editor: GrapesEditor,
    classDef: CanvasClassDefinition,
): CanvasClassDefinition[] {
    const existing = getCanvasClasses(editor);
    if (existing.some((cls) => cls.id === classDef.id)) return existing;
    const next = [...existing, classDef];
    setCanvasClasses(editor, next);
    return next;
}

/** Converts a merchant label into a stable readable class-name slug. */
export function slugifyClassLabel(label: string): string {
    const slug = label
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    return slug || 'style';
}

/** Creates a generated Canvas class definition from a merchant label. */
export function createCanvasClassDefinition(label: string): CanvasClassDefinition {
    const suffix = crypto.randomUUID().replace(/-/g, '').slice(0, 6);
    return {
        id: `${GENERATED_CLASS_PREFIX}${slugifyClassLabel(label)}-${suffix}`,
        label: label.trim(),
        createdAt: new Date().toISOString(),
    };
}

/** Returns generated Canvas class names currently applied to a component. */
export function getAppliedCanvasClassNames(component: Component): string[] {
    const classNames = component.getClasses() as unknown[];
    return classNames
        .map(String)
        .filter((className) => isCanvasClassName(className));
}

/**
 * Ensures the selected component has a generated Canvas class for native style edits.
 *
 * GrapesJS otherwise prefers component-specific selectors, which are commonly
 * emitted as generated IDs. Canvas makes class-based styling the default so
 * copied sections, history restores, and repeated elements can share styles.
 */
export function ensureCanvasStyleClass(
    editor: GrapesEditor,
    component: Component,
): CanvasClassDefinition | null {
    const applied = getAppliedCanvasClassNames(component);
    const existingClasses = getCanvasClasses(editor);
    const existingClassName = applied[0];

    if (existingClassName) {
        const existing = existingClasses.find((classDef) => classDef.id === existingClassName);
        if (existing) return existing;

        const classDef = {
            id: existingClassName,
            label: getComponentClassLabel(component),
            createdAt: new Date().toISOString(),
        };
        addCanvasClass(editor, classDef);
        return classDef;
    }

    const classDef = createCanvasClassDefinition(getComponentClassLabel(component));
    addCanvasClass(editor, classDef);
    component.addClass(classDef.id);
    return classDef;
}

/** Finds the merchant-facing label for a generated class name. */
export function getCanvasClassLabel(
    classes: CanvasClassDefinition[],
    className: string,
): string {
    return classes.find((cls) => cls.id === className)?.label ?? className;
}

/** Serializes all GrapesJS CSS rules that target a generated Canvas class. */
export function getCanvasClassCssRules(
    editor: GrapesEditor,
    className: string,
): unknown[] {
    if (!isCanvasClassName(className)) return [];
    return editor.Css.getRules(`.${className}`).map((rule) => rule.toJSON());
}

/** Imports saved GrapesJS CSS rule JSON for a store-level class. */
export function importCanvasClassCssRules(
    editor: GrapesEditor,
    cssRules: unknown[] | undefined,
): void {
    if (!Array.isArray(cssRules) || cssRules.length === 0) return;
    editor.Css.addCollection(
        cssRules as Parameters<typeof editor.Css.addCollection>[0],
        { extend: true },
    );
}

/**
 * Retargets serialized GrapesJS rules from one generated class to another.
 * This powers "duplicate class" without copying unrelated selectors or
 * mutating the original rule objects that may still be referenced by GrapesJS.
 */
export function retargetCanvasClassCssRules(
    rules: unknown[],
    sourceClassName: string,
    targetClassName: string,
): unknown[] {
    if (!isCanvasClassName(sourceClassName) || !isCanvasClassName(targetClassName)) return [];
    return rules.map((rule) => retargetRule(rule, sourceClassName, targetClassName));
}

/**
 * Counts components currently using a generated Canvas class.
 * GrapesJS performs selector lookup against the component tree, which avoids
 * walking internal models manually and stays aligned with editor behaviour.
 */
export function getCanvasClassUsageCount(editor: GrapesEditor, className: string): number {
    if (!isCanvasClassName(className)) return 0;
    return editor.getWrapper()?.find(`.${className}`).length ?? 0;
}

function retargetRule(rule: unknown, sourceClassName: string, targetClassName: string): unknown {
    if (!rule || typeof rule !== 'object') return rule;
    const cloned = JSON.parse(JSON.stringify(rule)) as Record<string, unknown>;
    cloned.selectors = retargetSelectors(cloned.selectors, sourceClassName, targetClassName);
    return cloned;
}

function retargetSelectors(selectors: unknown, sourceClassName: string, targetClassName: string): unknown {
    if (!Array.isArray(selectors)) return selectors;
    return selectors.map((selector) => {
        if (selector === sourceClassName) return targetClassName;
        if (selector && typeof selector === 'object') {
            const next = { ...(selector as Record<string, unknown>) };
            if (next.name === sourceClassName) next.name = targetClassName;
            if (next.label === sourceClassName) next.label = targetClassName;
            return next;
        }
        return selector;
    });
}

function getComponentClassLabel(component: Component): string {
    const type = String(component.get('type') ?? '').toLowerCase();
    if (COMPONENT_LABELS[type]) return COMPONENT_LABELS[type];

    const tagName = String(component.get('tagName') ?? '').toLowerCase();
    if (tagName === 'h1' || tagName === 'h2' || tagName === 'h3' || tagName === 'h4') return 'Heading';
    if (tagName === 'p') return 'Paragraph';
    if (tagName === 'a') return 'Link';
    if (tagName === 'section') return 'Section';
    if (tagName === 'img') return 'Image';

    return tagName ? `${tagName.charAt(0).toUpperCase()}${tagName.slice(1)}` : 'Element';
}
