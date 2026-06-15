/**
 * @module client/components/editor/Editor
 * GrapesJS React wrapper for Canvas.
 *
 * Mounts GrapesJS into a container div and manages its lifecycle. GrapesJS is
 * imported dynamically so the editor bundle is code-split from the page picker.
 *
 * Configuration:
 *   - Uses grapesjs-preset-webpage for native blocks, style manager, and layer manager.
 *   - Uses @silexlabs/grapesjs-symbols for reusable global sections.
 *   - Canvas uses a custom storage manager (server-side R2 via presigned URLs)
 *     instead of GrapesJS's built-in localStorage or REST storage.
 *   - The editor preview iframe is isolated from app styles via CSS reset in globals.css.
 *   - Brand settings (color, font) are injected as CSS custom properties into the
 *     preview iframe so merchants see accurate on-brand output while editing.
 *   - Block manager is suppressed from the preset's default panel and mounted into
 *     #canvas-block-panel so our React BlockPanel stays in control.
 *   - Layer manager is mounted into #canvas-layer-panel inside the EditorDrawer.
 *   - Style manager is mounted into #canvas-style-panel in RightSidebar — the native
 *     GrapesJS style manager renders the full UI including class selector and color picker.
 *   - Selector manager uses native class-first mode: merchants name and reuse classes
 *     the same way the GrapesJS demo works. No auto-generated ap-c-* classes.
 *   - Undo history is capped at 50 steps to prevent unbounded memory growth on
 *     long editing sessions.
 *
 * Ref usage:
 *   Parent components receive an `editorRef` so they can call `getProjectData()`,
 *   `getHtml()`, and `getCss()` on save without needing to lift editor state up.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Editor as GrapesEditor } from 'grapesjs';
import { registerContentBlocks } from './blocks/content';
import { registerEcommerceBlocks } from './blocks/ecommerce';
import { registerBcProductBlocks } from './blocks/bc-product';
import { registerTemplateBlocks } from './blocks/templates';
import {
    applyComponentStylePreset,
    applyStylePreset,
    getComponentStylePresets,
    setComponentStylePresets,
    type ComponentStylePreset,
} from './style-presets';
import { RESPONSIVE_VISIBILITY_CSS } from './responsive-visibility';
import { ANIMATION_CSS } from './animations';
import type { CanvasDesignTokens } from '@/lib/design-tokens';

export interface EditorRef {
    getProjectData: () => Record<string, unknown>;
    getHtml: () => string;
    getCss: () => string;
    loadHtml: (html: string, css?: string) => void;
    loadProjectData: (data: Record<string, unknown>) => void;
}

/** Combines Canvas system CSS with store-specific brand CSS for preview/publish. */
function buildCanvasSystemCss(brandCss?: string): string {
    return [RESPONSIVE_VISIBILITY_CSS, ANIMATION_CSS, brandCss].filter(Boolean).join('\n\n');
}

/**
 * Converts accidentally-saved `<body>...</body>` project output back into
 * GrapesJS component HTML. A body element can appear when older import flows
 * captured full BC page bodies; GrapesJS reports HTML for it but the canvas can
 * still look empty because the editable wrapper owns the actual iframe body.
 */
function getBodyInnerHtml(html: string): string | null {
    if (!html.trim().toLowerCase().startsWith('<body')) return null;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return doc.body.innerHTML.trim();
}

/**
 * Builds the GrapesJS style manager font-family property config.
 * Includes system fonts plus any brand/custom fonts from the design token set.
 * Brand fonts appear first so merchants see their own fonts at the top of the list.
 */
function buildFontFamilyProperty(tokens?: CanvasDesignTokens | null) {
    const systemFonts = [
        { id: 'Inter, sans-serif', label: 'Inter' },
        { id: 'system-ui, sans-serif', label: 'System UI' },
        { id: 'Georgia, serif', label: 'Georgia' },
        { id: '"Times New Roman", serif', label: 'Times New Roman' },
        { id: '"Arial", sans-serif', label: 'Arial' },
        { id: '"Helvetica Neue", Helvetica, sans-serif', label: 'Helvetica' },
        { id: 'Verdana, sans-serif', label: 'Verdana' },
        { id: '"Courier New", monospace', label: 'Courier New' },
    ];

    const brandFonts: { id: string; label: string }[] = [];
    if (tokens?.typography.bodyFont && tokens.typography.bodyFont !== 'Inter, sans-serif') {
        brandFonts.push({ id: tokens.typography.bodyFont, label: `Brand body (${tokens.typography.bodyFont.split(',')[0]})` });
    }
    if (tokens?.typography.headingFont && tokens.typography.headingFont !== tokens.typography.bodyFont) {
        brandFonts.push({ id: tokens.typography.headingFont, label: `Brand heading (${tokens.typography.headingFont.split(',')[0]})` });
    }
    for (const name of (tokens?.typography.customFonts ?? [])) {
        if (!brandFonts.some((f) => f.id === name) && !systemFonts.some((f) => f.id === name)) {
            brandFonts.push({ id: `"${name}", sans-serif`, label: name });
        }
    }

    return {
        name: 'font-family',
        type: 'select',
        options: [...brandFonts, ...systemFonts],
    };
}

interface EditorProps {
    /** Called once the GrapesJS instance is ready. */
    onReady?: (editor: GrapesEditor) => void;
    /** Called whenever the editor content changes (debounced). */
    onChange?: () => void;
    editorRef?: RefObject<EditorRef | null>;
    /** Brand CSS injected into the editor preview iframe. */
    brandCss?: string;
    /**
     * Full design token set — used to populate brand font/color options in the
     * style manager so merchants can pick their brand values directly.
     */
    designTokens?: CanvasDesignTokens | null;
    /**
     * Called when the merchant triggers Cmd/Ctrl+S inside the editor canvas.
     * EditorPage handles the actual save — this just bridges the keymap to the parent.
     */
    onSave?: () => void;
    /** Called when the merchant presses ? — opens the shortcut help overlay. */
    onShowHelp?: () => void;
    /** Called when the merchant presses Cmd/Ctrl+K — opens command palette. */
    onShowCommandPalette?: () => void;
}

export function Editor({
    onReady,
    onChange,
    editorRef,
    brandCss,
    designTokens,
    onSave,
    onShowHelp,
    onShowCommandPalette,
}: EditorProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const instanceRef = useRef<GrapesEditor | null>(null);
    // True when the canvas has no top-level components — drives the empty state overlay.
    const [isEmpty, setIsEmpty] = useState(true);

    useEffect(() => {
        if (!containerRef.current || instanceRef.current) return;

        let destroyed = false;

        async function init() {
            // Dynamically import GrapesJS and plugins so they are code-split from the page picker.
            const [grapesjsMod, presetMod, symbolsMod] = await Promise.all([
                import('grapesjs'),
                import('grapesjs-preset-webpage'),
                import('@silexlabs/grapesjs-symbols'),
            ]);
            const grapesjs = grapesjsMod.default;
            const grapesjsPresetWebpage = presetMod.default;
            const grapesjsSymbols = symbolsMod.default;

            if (destroyed || !containerRef.current) return;

            // usePlugin binds plugin options at init time — the correct GrapesJS 0.22 pattern
            // for passing opts alongside dynamic plugin functions.
            const pluginWebpage = grapesjs.usePlugin(grapesjsPresetWebpage, {
                blocks: [
                    'link-block', 'quote', 'text-basic',
                    'column1', 'column2', 'column3', 'column3-7',
                ],
                modalImportTitle: 'Import HTML',
                modalImportLabel: 'Paste HTML content here',
                modalImportContent: '',
                // Disable preset theme injection — Canvas manages its own theming via
                // --editor-* CSS variables and globals.css.
                useCustomTheme: false,
            });

            const pluginSymbols = grapesjs.usePlugin(grapesjsSymbols, {
                appendTo: '#canvas-symbols-panel',
                primaryColor: 'var(--editor-accent)',
                secondaryColor: 'var(--editor-surface-raised)',
                highlightColor: 'var(--editor-accent)',
                emptyText: 'No global sections yet. Select a block and use "Save as Global Section" to create one.',
            });

            const editor = grapesjs.init({
                container: containerRef.current,
                height: '100%',
                width: '100%',

                // Disable built-in storage — Canvas uses server-side R2 via the save flow.
                storageManager: false,

                // Suppress the built-in block panel UI by appending it to our React
                // mount point (hidden via CSS). This ensures BlocksView is constructed
                // and config.getSorter is set up — required for custom drag to work.
                blockManager: { appendTo: '#canvas-block-panel' },

                // Native class-first selector manager — same behaviour as the GrapesJS demo.
                // Merchants create and reuse named classes; no auto-generated ap-c-* IDs.
                selectorManager: { componentFirst: false },

                // Disable the default panels — replaced by our custom Toolbar.
                panels: { defaults: [] },

                // Style manager — mounts into #canvas-style-panel in RightSidebar.
                // The native GrapesJS style manager renders the visible UI with the class
                // selector input, pseudo-state picker, and all CSS properties including
                // the new color picker. Brand fonts are injected into font-family.
                styleManager: {
                    appendTo: '#canvas-style-panel',
                    sectors: [
                        {
                            name: 'Content',
                            open: true,
                            properties: [
                                'color', 'font-size', 'font-weight', 'font-style',
                                buildFontFamilyProperty(designTokens),
                                'text-align', 'text-decoration',
                                'line-height', 'letter-spacing',
                            ],
                        },
                        {
                            name: 'Style',
                            open: false,
                            properties: [
                                'background-color', 'background-image',
                                'border-radius', 'border',
                                'border-width', 'border-style', 'border-color',
                                'box-shadow', 'opacity',
                            ],
                        },
                        {
                            name: 'Layout',
                            open: false,
                            properties: [
                                'display', 'flex-direction', 'flex-wrap',
                                'justify-content', 'align-items', 'gap',
                                'width', 'height', 'min-width', 'max-width',
                                'min-height', 'max-height',
                                'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
                                'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
                            ],
                        },
                        {
                            name: 'Position',
                            open: false,
                            properties: [
                                'position', 'top', 'right', 'bottom', 'left', 'z-index',
                                'overflow',
                            ],
                        },
                    ],
                },

                // Layer manager — custom panel mount. Canvas keeps the native
                // sortable layer tree and adds React controls above it.
                layerManager: {
                    appendTo: '#canvas-layer-panel',
                    scrollCanvas: { behavior: 'smooth', block: 'center' },
                    scrollLayers: { behavior: 'auto', block: 'nearest' },
                    showWrapper: false,
                },

                // Device manager — desktop/tablet/mobile toggles in Toolbar.
                deviceManager: {
                    devices: [
                        { name: 'Desktop', width: '' },
                        { name: 'Tablet', width: '768px', widthMedia: '992px' },
                        { name: 'Mobile', width: '375px', widthMedia: '480px' },
                    ],
                },

                // Canvas styles — inject brand CSS into the preview iframe.
                canvas: {
                    styles: [{ type: 'css', content: buildCanvasSystemCss(brandCss) }],
                },

                // Cap undo history to prevent unbounded memory growth on long sessions.
                undoManager: { maximumStackLength: 50 },

                // Plugins are bound via usePlugin above so options are co-located with the plugin.
                plugins: [pluginWebpage, pluginSymbols],
            });

            instanceRef.current = editor;

            // Track whether the canvas is empty so we can show a helpful overlay.
            // GrapesJS fires component:add/remove at the model level — we check the
            // wrapper component's children count because that represents top-level blocks.
            function syncEmptyState() {
                const wrapper = editor.getWrapper();
                setIsEmpty(!wrapper || wrapper.components().length === 0);
            }
            function refreshCanvasState() {
                syncEmptyState();
                editor.refresh();
            }
            editor.on('component:add component:remove load', syncEmptyState);
            syncEmptyState();

            // The webpage preset adds its own panel buttons (undo, redo, device toggles,
            // export, clear canvas, etc.) and resets the panels config. We use our own
            // Toolbar for all of that — clear every panel the preset installed so its
            // chrome doesn't appear alongside ours.
            editor.Panels.getPanels().reset([]);

            // The webpage preset registers blocks under the 'Basic' category.
            // Remap them to 'Content' so they appear alongside our custom content blocks
            // in BlockPanel rather than as a separate uncategorized section.
            const PRESET_BLOCK_IDS = ['link-block', 'quote', 'text-basic', 'column1', 'column2', 'column3', 'column3-7'];
            for (const blockId of PRESET_BLOCK_IDS) {
                const block = editor.Blocks.get(blockId);
                if (block) block.set('category', 'Content');
            }

            // Register all block sets. BC product blocks are rendered in the
            // block panel regardless of tier — BlockPanel gates them visually.
            // Templates are full-page layouts shown at the top of the block panel.
            registerTemplateBlocks(editor);
            registerContentBlocks(editor);
            registerEcommerceBlocks(editor);
            registerBcProductBlocks(editor);

            // Wire up the editorRef so parent components can call save/load methods.
            if (editorRef) {
                (editorRef as React.MutableRefObject<EditorRef>).current = {
                    getProjectData: () => ({
                        ...editor.getProjectData() as Record<string, unknown>,
                        componentStylePresets: getComponentStylePresets(editor),
                    }),
                    getHtml: () => editor.getHtml(),
                    getCss: () => [editor.getCss() ?? '', RESPONSIVE_VISIBILITY_CSS].filter(Boolean).join('\n\n'),
                    loadHtml: (html, css) => {
                        // No-marker BigCommerce pages do not have Canvas project
                        // JSON yet. Import their published body as editable
                        // components so the first Canvas publish can own it.
                        editor.setComponents(getBodyInnerHtml(html) ?? html);
                        if (css?.trim()) editor.setStyle(css);
                        refreshCanvasState();
                    },
                    loadProjectData: (data) => {
                        const { componentStylePresets, ...grapesData } = data;
                        editor.loadProjectData(grapesData);
                        const bodyInnerHtml = getBodyInnerHtml(editor.getHtml());
                        if (bodyInnerHtml) {
                            const css = editor.getCss() ?? '';
                            editor.setComponents(bodyInnerHtml);
                            if (css.trim()) editor.setStyle(css);
                        }
                        setComponentStylePresets(
                            editor,
                            Array.isArray(componentStylePresets)
                                ? componentStylePresets as ComponentStylePreset[]
                                : [],
                        );
                        refreshCanvasState();
                    },
                };
            }

            if (onChange) {
                // Debounce onChange so rapid keystrokes don't flood the parent.
                let timer: ReturnType<typeof setTimeout>;
                editor.on('change', () => {
                    clearTimeout(timer);
                    timer = setTimeout(onChange, 400);
                });
            }

            // Register canvas-level keyboard shortcuts via GrapesJS Keymaps.
            // Keymaps fire when focus is inside the editor canvas iframe.
            const km = editor.Keymaps;

            // Cmd/Ctrl+S — Save & publish (delegates up to the EditorPage handler).
            km.add('canvas:save', '⌘+s, ctrl+s', () => {
                onSave?.();
            });

            // Cmd/Ctrl+D — Duplicate the selected component in-place.
            // GrapesJS's tlb-clone command handles sibling insertion.
            km.add('canvas:duplicate', '⌘+d, ctrl+d', (ed) => {
                if (ed.getSelected()) ed.runCommand('tlb-clone');
            });

            // Alt+↑ — Move selected component one position earlier among its siblings.
            km.add('canvas:move-up', 'alt+arrowup', (ed) => {
                const sel = ed.getSelected();
                if (!sel) return;
                const parent = sel.parent();
                if (!parent) return;
                const comps = parent.components();
                const idx = comps.indexOf(sel);
                if (idx > 0) {
                    comps.remove(sel, { temporary: true } as Parameters<typeof comps.remove>[1]);
                    comps.add(sel, { at: idx - 1 });
                }
            });

            // Alt+↓ — Move selected component one position later among its siblings.
            km.add('canvas:move-down', 'alt+arrowdown', (ed) => {
                const sel = ed.getSelected();
                if (!sel) return;
                const parent = sel.parent();
                if (!parent) return;
                const comps = parent.components();
                const idx = comps.indexOf(sel);
                if (idx < comps.length - 1) {
                    comps.remove(sel, { temporary: true } as Parameters<typeof comps.remove>[1]);
                    comps.add(sel, { at: idx + 1 });
                }
            });

            // Shift+/ (i.e. ?) — Open keyboard shortcut help overlay.
            km.add('canvas:help', 'shift+/', () => {
                onShowHelp?.();
            });

            // Cmd/Ctrl+K — Open command palette for common editor actions.
            km.add('canvas:command-palette', '⌘+k, ctrl+k', () => {
                onShowCommandPalette?.();
            });

            // Style presets create named classes so merchants can refine the preset
            // globally after applying it — same model as native GrapesJS classes.
            editor.Commands.add('canvas:apply-style-preset', {
                run(ed, _sender, options) {
                    const opts = options as { component?: unknown; presetId?: unknown };
                    const component = opts.component ?? ed.getSelected();
                    if (
                        !component
                        || typeof opts.presetId !== 'string'
                        || typeof (component as { addClass?: unknown }).addClass !== 'function'
                    ) {
                        return;
                    }
                    applyStylePreset(ed, component as Parameters<typeof applyStylePreset>[1], opts.presetId);
                },
            });

            editor.Commands.add('canvas:apply-component-style-preset', {
                run(ed, _sender, options) {
                    const opts = options as { component?: unknown; preset?: unknown };
                    const component = opts.component ?? ed.getSelected();
                    if (
                        !component
                        || !opts.preset
                        || typeof (component as { addClass?: unknown }).addClass !== 'function'
                    ) {
                        return;
                    }
                    applyComponentStylePreset(
                        ed,
                        component as Parameters<typeof applyComponentStylePreset>[1],
                        opts.preset as ComponentStylePreset,
                    );
                },
            });

            onReady?.(editor);
        }

        init().catch(console.error);

        return () => {
            destroyed = true;
            if (instanceRef.current) {
                instanceRef.current.destroy();
                instanceRef.current = null;
            }
        };
    // editorRef is a ref object — stable across renders. onReady/onChange are
    // intentionally omitted: re-running init on prop change would destroy and
    // remount the editor, losing all unsaved content.
    }, []);

    // Update brand CSS in the preview iframe when settings change without remounting.
    useEffect(() => {
        const editor = instanceRef.current;
        if (!editor) return;
        const doc = editor.Canvas.getDocument();
        if (!doc) return;
        const existing = doc.getElementById('canvas-brand-css');
        if (existing) {
            existing.textContent = buildCanvasSystemCss(brandCss);
        } else {
            const style = doc.createElement('style');
            style.id = 'canvas-brand-css';
            style.textContent = buildCanvasSystemCss(brandCss);
            doc.head?.appendChild(style);
        }
    }, [brandCss]);

    return (
        <div className="relative h-full w-full">
            <div
                ref={containerRef}
                className="h-full w-full"
                // GrapesJS mounts its own DOM inside this container.
            />
            {/*
             * Empty canvas hint — shown when no blocks have been dropped yet.
             * Pointer-events are disabled so clicks pass through to GrapesJS.
             * Fades out as soon as the first component is added.
             */}
            {isEmpty && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-zinc-950/60">
                    <div className="rounded-xl border border-zinc-700/60 bg-zinc-900/90 px-8 py-6 text-center shadow-xl backdrop-blur-sm">
                        <p className="text-sm font-medium text-zinc-300">
                            Drag a block from the left panel to get started
                        </p>
                        <p className="mt-1 text-xs text-zinc-500">
                            Or pick a full-page template from the Templates category
                        </p>
                        <div className="mt-4 flex items-center justify-center gap-4 text-[11px] text-zinc-600">
                            <span><kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-zinc-400">Ctrl+Z</kbd> Undo</span>
                            <span><kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-zinc-400">Ctrl+Y</kbd> Redo</span>
                            <span><kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-zinc-400">Del</kbd> Delete selected</span>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
