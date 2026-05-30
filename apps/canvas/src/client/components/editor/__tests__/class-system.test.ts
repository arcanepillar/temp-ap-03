import { describe, expect, it, vi } from 'vitest';
import type { Editor as GrapesEditor } from 'grapesjs';
import {
    addCanvasClass,
    ensureCanvasStyleClass,
    getCanvasClassUsageCount,
    getCanvasClassCssRules,
    getCanvasClasses,
    importCanvasClassCssRules,
    isCanvasClassName,
    retargetCanvasClassCssRules,
    setCanvasClasses,
} from '../class-system';

function editorMock() {
    let stored: unknown;
    const addCollection = vi.fn();
    const editor = {
        getModel: () => ({
            get: () => stored,
            set: (_key: string, value: unknown) => { stored = value; },
        }),
        Css: {
            getRules: vi.fn(() => [
                { toJSON: () => ({ selectors: ['ap-c-button-123abc'], style: { color: 'red' } }) },
            ]),
            addCollection,
        },
        getWrapper: () => ({
            find: vi.fn((selector: string) => selector === '.ap-c-button-123abc' ? [{}, {}] : []),
        }),
    } as unknown as GrapesEditor;
    return { editor, addCollection };
}

describe('class-system', () => {
    it('recognizes only generated Canvas class names', () => {
        expect(isCanvasClassName('ap-c-card-123abc')).toBe(true);
        expect(isCanvasClassName('ap-card')).toBe(false);
        expect(isCanvasClassName('merchant-class')).toBe(false);
    });

    it('stores a unique normalized class metadata list', () => {
        const { editor } = editorMock();
        setCanvasClasses(editor, [
            { id: 'ap-c-card-111111', label: 'Card', createdAt: '2026-01-01T00:00:00.000Z' },
            { id: 'external-card', label: 'Bad', createdAt: '2026-01-01T00:00:00.000Z' },
            { id: 'ap-c-card-111111', label: 'Card Updated', createdAt: '2026-01-02T00:00:00.000Z' },
        ]);

        expect(getCanvasClasses(editor)).toEqual([
            { id: 'ap-c-card-111111', label: 'Card Updated', createdAt: '2026-01-02T00:00:00.000Z' },
        ]);
    });

    it('does not duplicate class metadata on add', () => {
        const { editor } = editorMock();
        const classDef = { id: 'ap-c-button-123abc', label: 'Button', createdAt: '2026-01-01T00:00:00.000Z' };
        addCanvasClass(editor, classDef);
        addCanvasClass(editor, classDef);
        expect(getCanvasClasses(editor)).toHaveLength(1);
    });

    it('creates a generated style class for components without one', () => {
        const { editor } = editorMock();
        const classes: string[] = [];
        const component = {
            getClasses: () => classes,
            addClass: vi.fn((className: string) => { classes.push(className); }),
            get: vi.fn((key: string) => key === 'tagName' ? 'section' : ''),
        };

        const classDef = ensureCanvasStyleClass(editor, component as never);

        expect(classDef?.id).toMatch(/^ap-c-section-/);
        expect(component.addClass).toHaveBeenCalledWith(classDef?.id);
        expect(getCanvasClasses(editor)).toEqual([classDef]);
    });

    it('reuses an existing generated style class instead of adding duplicates', () => {
        const { editor } = editorMock();
        const component = {
            getClasses: () => ['ap-c-card-123abc'],
            addClass: vi.fn(),
            get: vi.fn((key: string) => key === 'tagName' ? 'div' : ''),
        };
        addCanvasClass(editor, {
            id: 'ap-c-card-123abc',
            label: 'Card',
            createdAt: '2026-01-01T00:00:00.000Z',
        });

        const classDef = ensureCanvasStyleClass(editor, component as never);

        expect(classDef?.id).toBe('ap-c-card-123abc');
        expect(component.addClass).not.toHaveBeenCalled();
        expect(getCanvasClasses(editor)).toHaveLength(1);
    });

    it('exports and imports GrapesJS CSS rules for store classes', () => {
        const { editor, addCollection } = editorMock();
        expect(getCanvasClassCssRules(editor, 'ap-c-button-123abc')).toEqual([
            { selectors: ['ap-c-button-123abc'], style: { color: 'red' } },
        ]);

        const rules = [{ selectors: ['ap-c-button-123abc'], style: { color: 'blue' } }];
        importCanvasClassCssRules(editor, rules);
        expect(addCollection).toHaveBeenCalledWith(rules, { extend: true });
    });

    it('retargets CSS rules when duplicating a generated class', () => {
        expect(retargetCanvasClassCssRules(
            [
                { selectors: ['ap-c-button-123abc'], style: { color: 'red' } },
                { selectors: [{ name: 'ap-c-button-123abc', label: 'ap-c-button-123abc' }], style: { padding: '8px' } },
            ],
            'ap-c-button-123abc',
            'ap-c-button-copy-456def',
        )).toEqual([
            { selectors: ['ap-c-button-copy-456def'], style: { color: 'red' } },
            { selectors: [{ name: 'ap-c-button-copy-456def', label: 'ap-c-button-copy-456def' }], style: { padding: '8px' } },
        ]);
    });

    it('counts components using a generated class', () => {
        const { editor } = editorMock();
        expect(getCanvasClassUsageCount(editor, 'ap-c-button-123abc')).toBe(2);
        expect(getCanvasClassUsageCount(editor, 'merchant-button')).toBe(0);
    });
});
