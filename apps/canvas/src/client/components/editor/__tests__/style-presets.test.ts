import { describe, expect, it, vi } from 'vitest';
import type { Component, Editor as GrapesEditor } from 'grapesjs';
import {
    applyComponentStylePreset,
    deleteComponentStylePreset,
    getComponentPresetType,
    getComponentStylePresets,
    saveComponentStylePreset,
} from '../style-presets';

function editorMock() {
    let stored: unknown;
    const setClassRule = vi.fn();
    const select = vi.fn();
    const editor = {
        getModel: () => ({
            get: () => stored,
            set: (_key: string, value: unknown) => { stored = value; },
        }),
        Css: { setClassRule },
        StyleManager: { select },
    } as unknown as GrapesEditor;
    return { editor, setClassRule, select };
}

function componentMock(type: string, styles: Record<string, string> = {}): Component {
    const addClass = vi.fn();
    return {
        get: (key: string) => key === 'type' ? type : undefined,
        getStyle: () => styles,
        addClass,
    } as unknown as Component;
}

describe('component style presets', () => {
    it('saves and deletes presets scoped to a component type', () => {
        const { editor } = editorMock();
        const component = componentMock('ap-image', { 'border-radius': '12px' });

        const preset = saveComponentStylePreset(editor, component, 'Rounded Image');

        expect(preset).toEqual(expect.objectContaining({
            label: 'Rounded Image',
            componentType: 'ap-image',
            styles: { 'border-radius': '12px' },
        }));
        expect(getComponentStylePresets(editor)).toHaveLength(1);

        deleteComponentStylePreset(editor, preset!.id);
        expect(getComponentStylePresets(editor)).toHaveLength(0);
    });

    it('does not save empty component styles', () => {
        const { editor } = editorMock();
        expect(saveComponentStylePreset(editor, componentMock('ap-text'), 'Empty')).toBeNull();
    });

    it('applies matching presets as generated classes', () => {
        const { editor, setClassRule, select } = editorMock();
        const component = componentMock('ap-image');

        const className = applyComponentStylePreset(editor, component, {
            id: 'preset_1',
            label: 'Rounded Image',
            componentType: 'ap-image',
            styles: { 'border-radius': '12px' },
            createdAt: '2026-01-01T00:00:00.000Z',
        });

        expect(className).toMatch(/^ap-c-rounded-image-/);
        expect(setClassRule).toHaveBeenCalledWith(className, { 'border-radius': '12px' });
        expect(select).toHaveBeenCalledWith(`.${className}`, { component });
    });

    it('rejects presets for other component types', () => {
        const { editor } = editorMock();
        const component = componentMock('ap-gallery');

        expect(applyComponentStylePreset(editor, component, {
            id: 'preset_1',
            label: 'Rounded Image',
            componentType: 'ap-image',
            styles: { 'border-radius': '12px' },
            createdAt: '2026-01-01T00:00:00.000Z',
        })).toBeNull();
    });

    it('falls back to tag name when a component has no type', () => {
        const component = {
            get: (key: string) => key === 'tagName' ? 'section' : '',
        } as unknown as Component;
        expect(getComponentPresetType(component)).toBe('section');
    });
});
