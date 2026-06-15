import { describe, expect, it } from 'vitest';
import {
  CANVAS_PLUGIN_REGISTRY,
  getCanvasEditorPluginDefinition,
  listBlockedCanvasEditorPluginDecisions,
  listBrowserCertifiedCanvasEditorPluginIds,
  listOptionalCanvasEditorPluginIds,
  resolveCanvasEditorPluginById,
  resolveCanvasEditorPlugins,
  smokeCanvasEditorPluginRegistry,
} from '../plugin-registry';

describe('Canvas editor plugin registry', () => {
  it('contains the requested GrapesJS plugin set', () => {
    expect(CANVAS_PLUGIN_REGISTRY.map((plugin) => plugin.id)).toEqual([
      'grapesjs-preset-webpage',
      'grapesjs-blocks-basic',
      'grapesjs-plugin-forms',
      'grapesjs-component-countdown',
      'grapesjs-blocks-flexbox',
      'grapesjs-lory-slider',
      'grapesjs-tabs',
      'grapesjs-tooltip',
      'grapesjs-custom-code',
      'grapesjs-touch',
      'grapesjs-typed',
      'grapesjs-float',
      'grapesjs-style-gradient',
      'grapesjs-style-filter',
      'grapesjs-style-bg',
      'grapesjs-plugin-ckeditor',
      'grapesjs-tui-image-editor',
    ]);
  });

  it('resolves enabled plugins and records disabled entries', async () => {
    const plugin = () => undefined;

    await expect(resolveCanvasEditorPlugins([
      { enabled: true, id: 'enabled', importPlugin: async () => ({ default: plugin }), required: true },
      { enabled: false, id: 'disabled', importPlugin: async () => plugin },
    ])).resolves.toMatchObject({
      disabled: ['disabled'],
      failed: [],
      plugins: [plugin],
    });
  });

  it('gates optional plugins unless compatibility smoke enables them', async () => {
    await expect(resolveCanvasEditorPlugins([
      { enabled: true, id: 'optional', importPlugin: async () => ({ nope: true }) },
    ])).resolves.toMatchObject({
      disabled: ['optional'],
      failed: [],
      plugins: [],
    });
  });

  it('allows compatibility smoke tests to include optional plugins explicitly', async () => {
    const optionalPlugin = () => undefined;

    await expect(resolveCanvasEditorPlugins([
      { enabled: true, id: 'optional', importPlugin: async () => ({ default: optionalPlugin }) },
    ], { includeOptional: true })).resolves.toMatchObject({
      disabled: [],
      failed: [],
      plugins: [optionalPlugin],
    });
  });

  it('allows compatibility smoke tests to include specific optional plugins', async () => {
    const selectedPlugin = () => undefined;
    const skippedPlugin = () => undefined;

    await expect(resolveCanvasEditorPlugins([
      { enabled: true, id: 'selected', importPlugin: async () => ({ default: selectedPlugin }) },
      { enabled: true, id: 'skipped', importPlugin: async () => ({ default: skippedPlugin }) },
    ], { includeOptionalPluginIds: ['selected'] })).resolves.toMatchObject({
      disabled: ['skipped'],
      failed: [],
      plugins: [selectedPlugin],
    });
  });

  it('lists optional plugin ids without the required core editor plugins', () => {
    expect(listOptionalCanvasEditorPluginIds(CANVAS_PLUGIN_REGISTRY)).toEqual([
      'grapesjs-plugin-forms',
      'grapesjs-component-countdown',
      'grapesjs-blocks-flexbox',
      'grapesjs-lory-slider',
      'grapesjs-tabs',
      'grapesjs-tooltip',
      'grapesjs-custom-code',
      'grapesjs-touch',
      'grapesjs-typed',
      'grapesjs-float',
      'grapesjs-style-gradient',
      'grapesjs-style-filter',
      'grapesjs-style-bg',
      'grapesjs-plugin-ckeditor',
      'grapesjs-tui-image-editor',
    ]);
  });

  it('lists browser-certified plugins separately from blocked compatibility decisions', () => {
    expect(listBrowserCertifiedCanvasEditorPluginIds(CANVAS_PLUGIN_REGISTRY)).toEqual([
      'grapesjs-plugin-forms',
      'grapesjs-component-countdown',
      'grapesjs-blocks-flexbox',
      'grapesjs-tabs',
      'grapesjs-tooltip',
      'grapesjs-custom-code',
      'grapesjs-touch',
      'grapesjs-typed',
      'grapesjs-float',
      'grapesjs-style-gradient',
      'grapesjs-style-filter',
      'grapesjs-style-bg',
    ]);
    expect(listBlockedCanvasEditorPluginDecisions(CANVAS_PLUGIN_REGISTRY).map((plugin) => plugin.id)).toEqual([
      'grapesjs-lory-slider',
      'grapesjs-plugin-ckeditor',
      'grapesjs-tui-image-editor',
    ]);
  });

  it('keeps blocked plugins out of targeted browser-style resolution unless diagnostics are enabled', async () => {
    const blockedPlugin = () => undefined;

    await expect(resolveCanvasEditorPlugins([
      { browserStatus: 'blocked', enabled: true, id: 'blocked', importPlugin: async () => ({ default: blockedPlugin }) },
    ], { includeOptionalPluginIds: ['blocked'] })).resolves.toMatchObject({
      disabled: ['blocked'],
      failed: [],
      plugins: [],
    });
  });

  it('resolves one plugin by id for targeted smoke tests', async () => {
    const plugin = () => undefined;
    const registry = [{ enabled: true, id: 'targeted', importPlugin: async () => ({ default: plugin }) }];

    expect(getCanvasEditorPluginDefinition('targeted', registry)).toEqual(registry[0]);
    await expect(resolveCanvasEditorPluginById('targeted', registry)).resolves.toBe(plugin);
    await expect(resolveCanvasEditorPluginById('missing', registry)).rejects.toThrow('Unknown Canvas editor plugin: missing');
  });

  it('returns a full compatibility matrix without throwing on optional failures', async () => {
    const plugin = () => undefined;

    await expect(smokeCanvasEditorPluginRegistry([
      { enabled: true, id: 'required', importPlugin: async () => ({ default: plugin }), required: true },
      { enabled: true, id: 'optional-good', importPlugin: async () => plugin },
      { enabled: true, id: 'optional-bad', importPlugin: async () => ({ nope: true }) },
      { enabled: false, id: 'disabled', importPlugin: async () => plugin },
    ], { includeOptional: true })).resolves.toEqual([
      { error: null, id: 'required', required: true, status: 'resolved' },
      { error: null, id: 'optional-good', required: false, status: 'resolved' },
      { error: 'Plugin module did not export a function', id: 'optional-bad', required: false, status: 'failed' },
      { error: null, id: 'disabled', required: false, status: 'disabled' },
    ]);
  });

  it('smokes the real registry and reports every requested plugin', async () => {
    const results = await smokeCanvasEditorPluginRegistry();

    expect(results.map((result) => result.id)).toEqual(CANVAS_PLUGIN_REGISTRY.map((plugin) => plugin.id));
    expect(results.find((result) => result.id === 'grapesjs-preset-webpage')).toMatchObject({
      required: true,
      status: 'resolved',
    });
    expect(results.find((result) => result.id === 'grapesjs-blocks-basic')).toMatchObject({
      required: true,
      status: 'resolved',
    });
  });

  it('throws required plugin failures', async () => {
    await expect(resolveCanvasEditorPlugins([
      { enabled: true, id: 'required', importPlugin: async () => ({ nope: true }), required: true },
    ])).rejects.toThrow('Plugin module did not export a function');
  });
});
