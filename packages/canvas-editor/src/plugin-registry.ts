/**
 * @module plugin-registry
 * Compatibility-gated GrapesJS plugin registry. Third-party plugin failures
 * are isolated so one incompatible package cannot prevent the editor shell from
 * rendering with core GrapesJS.
 */
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./grapesjs-plugin-shims.d.ts" />
export interface CanvasEditorPluginDefinition {
  browserStatus?: 'blocked' | 'certified';
  decision?: string;
  enabled: boolean;
  id: string;
  importPlugin: () => Promise<unknown>;
  options?: Record<string, unknown>;
  required?: boolean;
}

export interface ResolvedCanvasEditorPlugins {
  disabled: string[];
  failed: Array<{ error: string; id: string }>;
  plugins: unknown[];
  pluginsOpts: Record<string, Record<string, unknown>>;
}

export interface CanvasEditorPluginSmokeResult {
  error: string | null;
  id: string;
  required: boolean;
  status: 'disabled' | 'failed' | 'resolved';
}

export interface ResolveCanvasEditorPluginsOptions {
  includeOptional?: boolean;
  includeOptionalPluginIds?: string[];
}

/**
 * Optional third-party GrapesJS plugins are compatibility gated. They remain in
 * the registry for smoke coverage, but only core-safe plugins boot by default.
 */
function optionalPluginsEnabled(entry: CanvasEditorPluginDefinition, options: ResolveCanvasEditorPluginsOptions): boolean {
  if (options.includeOptional) return true;
  if (entry.browserStatus === 'blocked' && !pendingPluginsAllowed()) return false;
  if (options.includeOptionalPluginIds?.includes(entry.id)) return true;
  const browserGlobal = globalThis as { window?: { localStorage?: { getItem: (key: string) => string | null } } };
  const storage = browserGlobal.window?.localStorage;
  if (storage?.getItem('canvas:v2:enable-optional-plugins') === 'true') return true;
  return parseOptionalPluginIds(storage?.getItem('canvas:v2:optional-plugin-ids')).includes(entry.id);
}

/** Allows targeted diagnostics for plugins deliberately blocked from normal editor boot. */
function pendingPluginsAllowed(): boolean {
  const browserGlobal = globalThis as { window?: { localStorage?: { getItem: (key: string) => string | null } } };
  return browserGlobal.window?.localStorage?.getItem('canvas:v2:allow-blocked-plugins') === 'true';
}

/** Returns true when a plugin should be resolved for this editor boot. */
function isPluginEnabled(entry: CanvasEditorPluginDefinition, options: ResolveCanvasEditorPluginsOptions): boolean {
  return entry.required || (entry.enabled && optionalPluginsEnabled(entry, options));
}

/**
 * Parses the browser smoke-test allowlist. The value may be comma-separated or
 * a JSON string array so Playwright and humans can both set it easily.
 */
function parseOptionalPluginIds(value: string | null | undefined): string[] {
  if (!value) return [];
  const trimmed = value.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
      }
    } catch {
      return [];
    }
  }

  return trimmed.split(',').map((item) => item.trim()).filter(Boolean);
}

export const CANVAS_PLUGIN_REGISTRY: CanvasEditorPluginDefinition[] = [
  { id: 'grapesjs-preset-webpage', importPlugin: () => import('grapesjs-preset-webpage') as Promise<unknown>, enabled: true, required: true, options: { useCustomTheme: false } },
  { id: 'grapesjs-blocks-basic', importPlugin: () => import('grapesjs-blocks-basic') as Promise<unknown>, enabled: true, required: true },
  { id: 'grapesjs-plugin-forms', importPlugin: () => import('grapesjs-plugin-forms') as Promise<unknown>, enabled: true, browserStatus: 'certified' },
  { id: 'grapesjs-component-countdown', importPlugin: () => import('grapesjs-component-countdown') as Promise<unknown>, enabled: true, browserStatus: 'certified' },
  { id: 'grapesjs-blocks-flexbox', importPlugin: () => import('grapesjs-blocks-flexbox') as Promise<unknown>, enabled: true, browserStatus: 'certified' },
  { id: 'grapesjs-lory-slider', importPlugin: () => import('grapesjs-lory-slider') as Promise<unknown>, enabled: true, browserStatus: 'blocked', decision: 'Imports successfully, but the bundle self-registers through grapesjs.plugins.add and stalls Canvas V2 browser initialization against GrapesJS 0.23.1.' },
  { id: 'grapesjs-tabs', importPlugin: () => import('grapesjs-tabs') as Promise<unknown>, enabled: true, browserStatus: 'certified' },
  { id: 'grapesjs-tooltip', importPlugin: () => import('grapesjs-tooltip') as Promise<unknown>, enabled: true, browserStatus: 'certified' },
  { id: 'grapesjs-custom-code', importPlugin: () => import('grapesjs-custom-code') as Promise<unknown>, enabled: true, browserStatus: 'certified' },
  { id: 'grapesjs-touch', importPlugin: () => import('grapesjs-touch') as Promise<unknown>, enabled: true, browserStatus: 'certified' },
  { id: 'grapesjs-typed', importPlugin: () => import('grapesjs-typed') as Promise<unknown>, enabled: true, browserStatus: 'certified' },
  { id: 'grapesjs-float', importPlugin: () => import('grapesjs-float') as Promise<unknown>, enabled: true, browserStatus: 'certified' },
  { id: 'grapesjs-style-gradient', importPlugin: () => import('grapesjs-style-gradient') as Promise<unknown>, enabled: true, browserStatus: 'certified' },
  { id: 'grapesjs-style-filter', importPlugin: () => import('grapesjs-style-filter') as Promise<unknown>, enabled: true, browserStatus: 'certified' },
  { id: 'grapesjs-style-bg', importPlugin: () => import('grapesjs-style-bg') as Promise<unknown>, enabled: true, browserStatus: 'certified' },
  { id: 'grapesjs-plugin-ckeditor', importPlugin: () => import('grapesjs-plugin-ckeditor') as Promise<unknown>, enabled: true, browserStatus: 'blocked', decision: 'The plugin injects CKEditor 4 from cdn.ckeditor.com by default. Canvas V2 needs a self-hosted or Canvas-owned RTE adapter before browser certification.' },
  { id: 'grapesjs-tui-image-editor', importPlugin: () => import('grapesjs-tui-image-editor') as Promise<unknown>, enabled: true, browserStatus: 'blocked', decision: 'The plugin injects Toast UI scripts/styles from uicdn.toast.com and defaults toward data URL asset writes. Canvas V2 now has first-party 1200w and Square media edits through the upload pipeline, so TUI stays blocked unless a full advanced image editor is needed.', options: { upload: true } },
];

/** Normalizes CommonJS and ESM plugin modules to the GrapesJS plugin function. */
function extractPluginFunction(loaded: unknown): unknown {
  return typeof loaded === 'function'
    ? loaded
    : (loaded && typeof loaded === 'object' && 'default' in loaded ? (loaded as { default?: unknown }).default : undefined);
}

/** Returns the registered plugin entry for a known GrapesJS plugin id. */
export function getCanvasEditorPluginDefinition(
  id: string,
  registry: CanvasEditorPluginDefinition[] = CANVAS_PLUGIN_REGISTRY,
): CanvasEditorPluginDefinition | null {
  return registry.find((entry) => entry.id === id) ?? null;
}

/** Lists optional plugin ids separately from required core editor plugins. */
export function listOptionalCanvasEditorPluginIds(
  registry: CanvasEditorPluginDefinition[] = CANVAS_PLUGIN_REGISTRY,
): string[] {
  return registry.filter((entry) => !entry.required).map((entry) => entry.id);
}

/** Lists optional plugin ids that are allowed to boot in normal browser smoke tests. */
export function listBrowserCertifiedCanvasEditorPluginIds(
  registry: CanvasEditorPluginDefinition[] = CANVAS_PLUGIN_REGISTRY,
): string[] {
  return registry.filter((entry) => !entry.required && entry.browserStatus === 'certified').map((entry) => entry.id);
}

/** Lists optional plugin decisions that are intentionally blocked from browser boot. */
export function listBlockedCanvasEditorPluginDecisions(
  registry: CanvasEditorPluginDefinition[] = CANVAS_PLUGIN_REGISTRY,
): Array<{ decision: string; id: string }> {
  return registry
    .filter((entry) => !entry.required && entry.browserStatus === 'blocked')
    .map((entry) => ({ id: entry.id, decision: entry.decision ?? 'Blocked from browser initialization pending compatibility certification.' }));
}

/**
 * Resolves a single registered plugin. Compatibility smoke tests use this to
 * certify one extension at a time instead of booting every optional plugin.
 */
export async function resolveCanvasEditorPluginById(
  id: string,
  registry: CanvasEditorPluginDefinition[] = CANVAS_PLUGIN_REGISTRY,
): Promise<unknown> {
  const entry = getCanvasEditorPluginDefinition(id, registry);
  if (!entry) throw new Error(`Unknown Canvas editor plugin: ${id}`);

  const plugin = extractPluginFunction(await entry.importPlugin());
  if (!plugin) throw new Error('Plugin module did not export a function');
  return plugin;
}

/**
 * Imports every registered plugin independently and returns a compatibility
 * report. Failures are data, not thrown errors, so CI can display the whole
 * matrix while the editor continues to boot with required plugins only.
 */
export async function smokeCanvasEditorPluginRegistry(
  registry: CanvasEditorPluginDefinition[] = CANVAS_PLUGIN_REGISTRY,
  options: ResolveCanvasEditorPluginsOptions = { includeOptional: true },
): Promise<CanvasEditorPluginSmokeResult[]> {
  const results: CanvasEditorPluginSmokeResult[] = [];

  for (const entry of registry) {
    if (!isPluginEnabled(entry, options)) {
      results.push({ error: null, id: entry.id, required: Boolean(entry.required), status: 'disabled' });
      continue;
    }

    try {
      await resolveCanvasEditorPluginById(entry.id, registry);
      results.push({ error: null, id: entry.id, required: Boolean(entry.required), status: 'resolved' });
    } catch (error) {
      results.push({
        error: error instanceof Error ? error.message : String(error),
        id: entry.id,
        required: Boolean(entry.required),
        status: 'failed',
      });
    }
  }

  return results;
}

/** Resolves enabled plugin functions and records any compatibility failures. */
export async function resolveCanvasEditorPlugins(
  registry: CanvasEditorPluginDefinition[] = CANVAS_PLUGIN_REGISTRY,
  options: ResolveCanvasEditorPluginsOptions = {},
): Promise<ResolvedCanvasEditorPlugins> {
  const result: ResolvedCanvasEditorPlugins = { disabled: [], failed: [], plugins: [], pluginsOpts: {} };

  for (const entry of registry) {
    if (!isPluginEnabled(entry, options)) {
      result.disabled.push(entry.id);
      continue;
    }

    try {
      const plugin = extractPluginFunction(await entry.importPlugin());
      if (!plugin) throw new Error('Plugin module did not export a function');
      result.plugins.push(plugin);
      if (entry.options) result.pluginsOpts[entry.id] = entry.options;
    } catch (error) {
      result.failed.push({ id: entry.id, error: error instanceof Error ? error.message : String(error) });
      if (entry.required) throw error;
    }
  }

  return result;
}
