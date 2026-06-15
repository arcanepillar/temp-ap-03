/**
 * @module react
 * Declarative GrapesJS React shell for Canvas V2. The app shell supplies data
 * and persistence callbacks; this package owns the editor chrome and command
 * wiring so UI changes do not alter save/publish behavior.
 */
import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import grapesjs, { type Component, type Editor, type EditorConfig } from 'grapesjs';
import 'grapesjs/dist/css/grapes.min.css';
import { Bookmark, Box, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, ClipboardList, Command, Copy, Eye, EyeOff, Gauge, History, ImageIcon, Layers3, Monitor, Moon, Paintbrush, PanelLeftClose, PanelLeftOpen, Redo2, RotateCcw, Save, SaveIcon, Settings2, Smartphone, Sparkles, Sun, Tablet, Trash2, Undo2, X } from 'lucide-react';
import { ANIMATION_CSS, ANIMATION_EASINGS, ANIMATION_PRESETS } from './animations';
import { CANVAS_BLOCK_CSS } from './canvas-blocks';
import { createCanvasRichTextEditorConfig, registerCanvasRichTextActions } from './canvas-rte';
import { resolveCanvasEditorPlugins, type ResolvedCanvasEditorPlugins } from './plugin-registry';
import { analyzeCanvasQuality, type CanvasQualityIssue } from './quality';
import { RESPONSIVE_VISIBILITY_CSS } from './responsive-visibility';
import type { CanvasBindingOption, CanvasEditorSlots, CanvasFontSource, CanvasQualitySnapshot } from './types';

export interface CanvasEditorShellProps {
  bindingOptions?: CanvasBindingOption[];
  fonts?: CanvasFontSource[];
  initialProject?: Record<string, unknown> | null;
  notice?: string | null;
  onBack?: () => void;
  onEditor?: (editor: Editor) => void;
  onPreview?: () => void;
  onReload?: () => void;
  onSaveBlock?: (payload: { css: string; html: string; projectData: Record<string, unknown> }) => Promise<void> | void;
  onSaveDraft?: (payload: { css: string; html: string; projectData: Record<string, unknown> }) => Promise<void> | void;
  onSavePublish?: (payload: { css: string; html: string; projectData: Record<string, unknown> }) => Promise<void> | void;
  onThemeModeChange?: (mode: CanvasEditorThemeMode) => void;
  quality?: CanvasQualitySnapshot | null;
  slots?: CanvasEditorSlots;
  targetTitle: string;
  themeMode?: CanvasEditorThemeMode;
}

type CanvasEditorThemeMode = 'dark' | 'light' | 'system';

type RailPanel = keyof CanvasEditorSlots | 'blocks' | 'myBlocks' | 'layers' | 'history' | 'media' | 'settings' | 'symbols';

const railItems: Array<{ id: RailPanel; icon: React.ReactNode; label: string }> = [
  { id: 'blocks', icon: <Box size={16} />, label: 'Blocks' },
  { id: 'myBlocks', icon: <Bookmark size={16} />, label: 'My Blocks' },
  { id: 'layers', icon: <Layers3 size={16} />, label: 'Layers' },
  { id: 'history', icon: <History size={16} />, label: 'History' },
  { id: 'media', icon: <ImageIcon size={16} />, label: 'Media' },
  { id: 'settings', icon: <Settings2 size={16} />, label: 'Target Settings' },
];

/**
 * Renders the Canvas editor with a custom GrapesJS React UI. `Canvas` disables
 * the built-in GrapesJS chrome, while nested components use `useEditor()`.
 */
export function CanvasEditorShell({
  bindingOptions = [],
  fonts = [],
  initialProject,
  notice,
  onBack,
  onEditor,
  onPreview,
  onReload,
  onSaveBlock,
  onSaveDraft,
  onSavePublish,
  onThemeModeChange,
  quality,
  slots,
  targetTitle,
  themeMode = 'system',
}: CanvasEditorShellProps) {
  const editorHostRef = useRef<HTMLDivElement | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [plugins, setPlugins] = useState<ResolvedCanvasEditorPlugins | null>(null);
  const [pluginError, setPluginError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    resolveCanvasEditorPlugins()
      .then((resolved) => {
        if (!cancelled) setPlugins(resolved);
      })
      .catch((error) => {
        if (!cancelled) setPluginError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const options = useMemo<Omit<EditorConfig, 'container'>>(() => ({
    height: '100%',
    blockManager: { appendTo: undefined },
    layerManager: { appendTo: undefined },
    storageManager: false,
    selectorManager: { componentFirst: false },
    panels: { defaults: [] },
    richTextEditor: createCanvasRichTextEditorConfig(),
    styleManager: {
      sectors: [
        { name: 'Content', open: true, properties: ['color', 'font-size', 'font-weight', 'font-style', 'font-family', 'text-align', 'line-height', 'letter-spacing'] },
        { name: 'Layout', open: false, properties: ['display', 'flex-direction', 'justify-content', 'align-items', 'gap', 'width', 'height', 'margin', 'padding'] },
        { name: 'Style', open: false, properties: ['background-color', 'background-image', 'border-radius', 'border', 'box-shadow', 'opacity'] },
      ],
    } as unknown as EditorConfig['styleManager'],
    deviceManager: {
      devices: [
        { id: 'desktop', name: 'Desktop', width: '' },
        { id: 'tablet', name: 'Tablet', width: '768px', widthMedia: '992px' },
        { id: 'mobile', name: 'Mobile', width: '375px', widthMedia: '480px' },
      ],
    },
    plugins: plugins?.plugins as EditorConfig['plugins'],
    pluginsOpts: plugins?.pluginsOpts as EditorConfig['pluginsOpts'],
  }), [plugins]);

  useEffect(() => {
    if (!plugins || !editorHostRef.current) return undefined;

    const instance = grapesjs.init({
      ...options,
      container: editorHostRef.current,
    });
    instance.Panels.getPanels().reset();
    registerCanvasDefaultBlocks(instance);
    registerCanvasRichTextActions(instance);
    registerCanvasFonts(instance, fonts);
    injectCanvasFeaturePreviewCss(instance, fonts);
    if (initialProject) instance.loadProjectData(initialProject);
    setEditor(instance);
    onEditor?.(instance);

    return () => {
      instance.destroy();
    };
  }, [fonts, initialProject, onEditor, options, plugins]);

  if (pluginError) {
    return <div className="ap-canvas-editor__plugin-error">Editor plugin setup failed: {pluginError}</div>;
  }

  if (!plugins) {
    return <div className="ap-canvas-editor__plugin-loading">Loading editor plugins...</div>;
  }

  return (
    <div className="ap-canvas-editor">
      {editor ? (
        <CanvasToolbar
          editor={editor}
          onBack={onBack}
          onPreview={onPreview}
          onReload={onReload}
          onSaveBlock={onSaveBlock}
          onSaveDraft={onSaveDraft}
          onSavePublish={onSavePublish}
          onThemeModeChange={onThemeModeChange}
          quality={quality}
          targetTitle={targetTitle}
          themeMode={themeMode}
        />
      ) : (
        <div className="ap-canvas-editor__plugin-loading">Initializing editor...</div>
      )}
      {notice ? <div className="ap-canvas-editor__notice">{notice}</div> : null}
      <div className="ap-canvas-editor__body">
        {editor ? <EditorRail editor={editor} slots={slots} /> : null}
        <main className="ap-canvas-editor__canvas">
          <div ref={editorHostRef} className="ap-canvas-editor__gjs-host" />
        </main>
        {editor ? <RightInspector bindingOptions={bindingOptions} editor={editor} onSaveBlock={onSaveBlock} /> : null}
      </div>
    </div>
  );
}

/**
 * Registers Canvas-owned starter blocks so the left Blocks panel is useful even
 * when optional third-party block plugins are disabled or change behavior.
 */
function registerCanvasDefaultBlocks(editor: Editor): void {
  const blockManager = editor.BlockManager;
  if (blockManager.get('canvas-section')) return;

  blockManager.add('canvas-section', {
    category: 'Canvas',
    content: '<section class="canvas-section"><h2>Section heading</h2><p>Add your content here.</p></section>',
    label: 'Section',
  });
  blockManager.add('canvas-two-column', {
    category: 'Canvas',
    content: '<section class="canvas-columns"><div><h3>Column one</h3><p>Content</p></div><div><h3>Column two</h3><p>Content</p></div></section>',
    label: 'Two Columns',
  });
  blockManager.add('canvas-button', {
    category: 'Canvas',
    content: '<a class="canvas-button" href="#">Call to action</a>',
    label: 'Button',
  });
  blockManager.add('canvas-image-text', {
    category: 'Canvas',
    content: '<section class="canvas-media-text"><img src="https://placehold.co/640x420" alt=""><div><h2>Image and text</h2><p>Describe the feature or product.</p></div></section>',
    label: 'Image + Text',
  });
  blockManager.add('canvas-slider', {
    category: 'Canvas',
    content: '<section class="canvas-slider" aria-label="Featured content slider"><div class="canvas-slider__track"><article class="canvas-slider__slide"><h3>Slide one</h3><p>Add promotional content, product highlights, or featured links.</p></article><article class="canvas-slider__slide"><h3>Slide two</h3><p>Duplicate slides or replace this copy with merchant content.</p></article><article class="canvas-slider__slide"><h3>Slide three</h3><p>This slider uses CSS scroll snap and needs no storefront JavaScript.</p></article></div></section>',
    label: 'Slider',
  });
}

/** Registers merchant-provided font families with GrapesJS Style Manager. */
function registerCanvasFonts(editor: Editor, fonts: CanvasFontSource[]): void {
  if (!fonts.length) return;

  const fontProperty = editor.StyleManager.getProperty('Content', 'font-family') as unknown as {
    set?: (key: string, value: unknown) => void;
  } | null;
  if (!fontProperty?.set) return;

  fontProperty.set('options', [
    ...fonts.map((font) => ({ id: quoteFontFamily(font.family), label: font.family })),
    { id: 'Arial, Helvetica, sans-serif', label: 'Arial' },
    { id: 'Georgia, serif', label: 'Georgia' },
    { id: 'Inter, ui-sans-serif, system-ui, sans-serif', label: 'Inter/System' },
  ]);
}

/** Injects Canvas feature preview CSS and merchant font links inside the GrapesJS iframe. */
function injectCanvasFeaturePreviewCss(editor: Editor, fonts: CanvasFontSource[]): void {
  const inject = () => {
    const frameDocument = editor.Canvas.getDocument();
    if (!frameDocument) return;

    for (const font of fonts) {
      const linkId = `ap-canvas-font-${stableDomId(font.family)}`;
      if (frameDocument.getElementById(linkId)) continue;
      const link = frameDocument.createElement('link');
      link.id = linkId;
      link.href = font.stylesheetUrl;
      link.rel = 'stylesheet';
      frameDocument.head.appendChild(link);
    }

    if (frameDocument.getElementById('ap-canvas-feature-preview')) return;

    const style = frameDocument.createElement('style');
    style.id = 'ap-canvas-feature-preview';
    style.textContent = `${CANVAS_BLOCK_CSS}\n\n${ANIMATION_CSS}\n\n${RESPONSIVE_VISIBILITY_CSS}`;
    frameDocument.head.appendChild(style);
  };

  editor.on('load', inject);
  editor.on('canvas:frame:load', inject);
  setTimeout(inject, 0);
}

/** Quotes font family names so GrapesJS stores CSS-safe font-family values. */
function quoteFontFamily(family: string): string {
  return /[\s"']/.test(family) ? `"${family.replace(/"/g, '\\"')}"` : family;
}

/** Builds stable DOM ids for injected merchant font links. */
function stableDomId(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'font';
}

function CanvasToolbar({
  editor,
  onBack,
  onPreview,
  onReload,
  onSaveBlock,
  onSaveDraft,
  onSavePublish,
  onThemeModeChange,
  quality,
  targetTitle,
  themeMode = 'system',
}: Omit<CanvasEditorShellProps, 'initialProject' | 'notice' | 'onEditor' | 'slots'> & { editor: Editor }) {
  const [theme, setTheme] = useState<CanvasEditorThemeMode>(themeMode);
  const [device, setDevice] = useState<'Desktop' | 'Mobile' | 'Tablet'>('Desktop');
  const [selected, setSelected] = useState<Component | null>(() => editor.getSelected() ?? null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [qualityOpen, setQualityOpen] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [savingBlock, setSavingBlock] = useState(false);
  const [saving, setSaving] = useState(false);
  const qualityIssues = useMemo(() => analyzeCanvasQuality(editor.getHtml(), editor.getCss() ?? '').issues, [editor, quality]);

  useEffect(() => {
    const syncSelection = () => setSelected(editor.getSelected() ?? null);
    editor.on('component:selected', syncSelection);
    editor.on('component:deselected', syncSelection);
    syncSelection();

    return () => {
      editor.off('component:selected', syncSelection);
      editor.off('component:deselected', syncSelection);
    };
  }, [editor]);

  useEffect(() => {
    setTheme(themeMode);
  }, [themeMode]);

  useEffect(() => {
    function handleKeydown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandPaletteOpen((current) => !current);
      }
      if (event.key === 'Escape') {
        setCommandPaletteOpen(false);
        setQualityOpen(false);
      }
    }

    window.addEventListener('keydown', handleKeydown);
    return () => window.removeEventListener('keydown', handleKeydown);
  }, []);

  function changeThemeMode(mode: CanvasEditorThemeMode) {
    setTheme(mode);
    onThemeModeChange?.(mode);
  }

  function selectDevice(nextDevice: 'Desktop' | 'Mobile' | 'Tablet') {
    editor.Devices.select(nextDevice);
    setDevice(nextDevice);
  }

  function runCommand(action: () => void | Promise<void>) {
    setCommandPaletteOpen(false);
    void action();
  }

  async function saveDraft() {
    if (!onSaveDraft) return;
    setSavingDraft(true);
    try {
      await onSaveDraft({
        css: editor.getCss() ?? '',
        html: editor.getHtml(),
        projectData: editor.getProjectData() as Record<string, unknown>,
      });
    } finally {
      setSavingDraft(false);
    }
  }

  async function saveBlock() {
    if (!onSaveBlock) return;
    const selectedComponent = editor.getSelected();
    if (!selectedComponent) return;
    setSavingBlock(true);
    try {
      await onSaveBlock({
        css: editor.getCss() ?? '',
        html: selectedComponent.toHTML(),
        projectData: selectedComponent.toJSON() as Record<string, unknown>,
      });
    } finally {
      setSavingBlock(false);
    }
  }

  async function save() {
    if (!onSavePublish) return;
    setSaving(true);
    try {
      await onSavePublish({
        css: editor.getCss() ?? '',
        html: editor.getHtml(),
        projectData: editor.getProjectData() as Record<string, unknown>,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <header className="ap-canvas-editor__toolbar">
      <div className="ap-canvas-editor__toolbar-target">
        <button type="button" aria-label="Back" onClick={onBack} title="Back to targets"><ChevronLeft size={15} /> <span className="ap-canvas-editor__toolbar-label">Back</span></button>
        <strong className="ap-canvas-editor__title">{targetTitle}</strong>
      </div>
      <div className="ap-canvas-editor__toolbar-group" role="group" aria-label="History">
        <button type="button" aria-label="Undo" onClick={() => editor.UndoManager.undo()} title="Undo"><Undo2 size={15} /></button>
        <button type="button" aria-label="Redo" onClick={() => editor.UndoManager.redo()} title="Redo"><Redo2 size={15} /></button>
      </div>
      <div className="ap-canvas-editor__toolbar-group" role="group" aria-label="Device preview">
        {(['Desktop', 'Tablet', 'Mobile'] as const).map((item) => (
          <button
            key={item}
            type="button"
            aria-label={item}
            aria-pressed={device === item}
            onClick={() => selectDevice(item)}
            title={item}
          >
            {item === 'Desktop' ? <Monitor size={15} /> : item === 'Tablet' ? <Tablet size={15} /> : <Smartphone size={15} />}
          </button>
        ))}
      </div>
      <div className="ap-canvas-editor__toolbar-group" role="group" aria-label="Theme preview">
        {(['light', 'system', 'dark'] as const).map((mode) => (
          <button key={mode} type="button" aria-label={`Theme: ${mode}`} aria-pressed={theme === mode} onClick={() => changeThemeMode(mode)} title={`Theme: ${mode}`}>
            {mode === 'light' ? <Sun size={15} /> : mode === 'dark' ? <Moon size={15} /> : <Monitor size={15} />}
          </button>
        ))}
      </div>
      <span className="ap-canvas-editor__spacer" />
      <button type="button" className="ap-canvas-editor__command-button" aria-label="Command" aria-expanded={commandPaletteOpen} onClick={() => setCommandPaletteOpen(true)} title="Open command palette">
        <Command size={15} /> <span className="ap-canvas-editor__toolbar-label">Command</span>
      </button>
      {quality ? (
        <div className="ap-canvas-editor__quality-wrap">
          <button type="button" className="ap-canvas-editor__quality" aria-expanded={qualityOpen} onClick={() => setQualityOpen((current) => !current)} title="Latest publish quality score">
            <Gauge size={14} /> <span>Quality</span><strong>{quality.score}</strong>
          </button>
          {qualityOpen ? <QualityPopover issues={qualityIssues} quality={quality} /> : null}
        </div>
      ) : null}
      <div className="ap-canvas-editor__toolbar-group ap-canvas-editor__toolbar-group--actions" role="group" aria-label="Target actions">
        <button type="button" aria-label="Preview" onClick={onPreview} title="Open live preview"><Eye size={15} /> <span className="ap-canvas-editor__toolbar-label">Preview</span></button>
        <button type="button" aria-label="Reload" onClick={onReload} title="Reload from published"><RotateCcw size={15} /> <span className="ap-canvas-editor__toolbar-label">Reload</span></button>
        <button type="button" aria-label="Save Block" onClick={saveBlock} disabled={!selected || savingBlock} title="Save selection as block"><Bookmark size={15} /> <span className="ap-canvas-editor__toolbar-label">{savingBlock ? 'Saving...' : 'Save Block'}</span></button>
        <button type="button" aria-label="Save Draft" onClick={saveDraft} disabled={savingDraft} title="Save draft"><SaveIcon size={15} /> <span className="ap-canvas-editor__toolbar-label">{savingDraft ? 'Saving...' : 'Save Draft'}</span></button>
        <button type="button" aria-label="Save & Publish" onClick={save} disabled={saving} className="ap-canvas-editor__publish"><Save size={15} /> <span className="ap-canvas-editor__toolbar-label">{saving ? 'Saving...' : 'Save & Publish'}</span></button>
      </div>
      {commandPaletteOpen ? (
        <CommandPalette
          commands={[
            { description: 'Revert the latest canvas edit.', group: 'Edit', label: 'Undo', run: () => { editor.UndoManager.undo(); }, shortcut: 'Cmd Z' },
            { description: 'Reapply the latest reverted edit.', group: 'Edit', label: 'Redo', run: () => { editor.UndoManager.redo(); }, shortcut: 'Shift Cmd Z' },
            { description: 'Show the block library in the left rail.', group: 'Panels', label: 'Open Blocks', run: () => { editor.trigger('canvas:rail:open', 'blocks'); } },
            { description: 'Show the component hierarchy.', group: 'Panels', label: 'Open Layers', run: () => { editor.trigger('canvas:rail:open', 'layers'); } },
            { description: 'Show uploaded media assets.', group: 'Panels', label: 'Open Media', run: () => { editor.trigger('canvas:rail:open', 'media'); } },
            { description: 'Switch the canvas to desktop width.', group: 'Preview', label: 'Preview Desktop', run: () => selectDevice('Desktop') },
            { description: 'Switch the canvas to tablet width.', group: 'Preview', label: 'Preview Tablet', run: () => selectDevice('Tablet') },
            { description: 'Switch the canvas to mobile width.', group: 'Preview', label: 'Preview Mobile', run: () => selectDevice('Mobile') },
            { description: 'Use the light editor theme.', group: 'Theme', label: 'Theme Light', run: () => changeThemeMode('light') },
            { description: 'Follow the system color preference.', group: 'Theme', label: 'Theme System', run: () => changeThemeMode('system') },
            { description: 'Use the dark editor theme.', group: 'Theme', label: 'Theme Dark', run: () => changeThemeMode('dark') },
            { description: 'Open the storefront preview URL.', disabled: !onPreview, group: 'Target', label: 'Open Live Preview', run: () => onPreview?.() },
            { description: 'Discard draft changes and reload published content.', disabled: !onReload, group: 'Target', label: 'Reload Published', run: () => onReload?.() },
            { description: selected ? 'Save the selected element into My Blocks.' : 'Select an element before saving a reusable block.', disabled: !onSaveBlock || !selected || savingBlock, group: 'Target', label: 'Save Selection As Block', run: saveBlock },
            { description: 'Save the current target without publishing.', disabled: !onSaveDraft || savingDraft, group: 'Target', label: 'Save Draft', run: saveDraft },
            { description: 'Save and publish the current target.', disabled: !onSavePublish || saving, group: 'Target', label: 'Save & Publish', run: save },
          ]}
          onClose={() => setCommandPaletteOpen(false)}
          onRun={runCommand}
        />
      ) : null}
    </header>
  );
}

interface CanvasCommandPaletteItem {
  description: string;
  disabled?: boolean;
  group: string;
  label: string;
  run: () => void | Promise<void>;
  shortcut?: string;
}

/** Shows a keyboard-friendly command surface for existing Canvas editor actions. */
function CommandPalette({
  commands,
  onClose,
  onRun,
}: {
  commands: CanvasCommandPaletteItem[];
  onClose: () => void;
  onRun: (action: () => void | Promise<void>) => void;
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const normalizedQuery = query.trim().toLowerCase();
  const visibleCommands = commands.filter((command) => (
    command.label.toLowerCase().includes(normalizedQuery)
    || command.description.toLowerCase().includes(normalizedQuery)
    || command.group.toLowerCase().includes(normalizedQuery)
  ));
  const enabledCommands = visibleCommands.filter((command) => !command.disabled);
  const groups = Array.from(new Set(visibleCommands.map((command) => command.group)));
  const activeCommand = enabledCommands[activeIndex] ?? enabledCommands[0] ?? null;

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  function moveActive(delta: number) {
    if (enabledCommands.length === 0) return;
    setActiveIndex((current) => (current + delta + enabledCommands.length) % enabledCommands.length);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveActive(1);
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveActive(-1);
    }
    if (event.key === 'Enter' && activeCommand) {
      event.preventDefault();
      onRun(activeCommand.run);
    }
  }

  return (
    <div className="ap-canvas-editor__command-overlay" role="dialog" aria-modal="true" aria-label="Command palette" onMouseDown={onClose}>
      <div className="ap-canvas-editor__command-palette" onMouseDown={(event) => event.stopPropagation()}>
        <header>
          <div>
            <strong>Command Palette</strong>
            <span>Run editor actions without leaving the canvas.</span>
          </div>
          <button type="button" aria-label="Close command palette" onClick={onClose}><X size={15} /></button>
        </header>
        <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={handleKeyDown} placeholder="Search commands" />
        <div className="ap-canvas-editor__command-list">
          {groups.map((group) => (
            <section key={group}>
              <strong>{group}</strong>
              {visibleCommands.filter((command) => command.group === group).map((command) => (
                <button key={command.label} type="button" data-active={activeCommand?.label === command.label ? 'true' : undefined} disabled={command.disabled} onClick={() => onRun(command.run)}>
                  <Command size={14} />
                  <span>
                    <strong>{command.label}</strong>
                    <em>{command.description}</em>
                  </span>
                  {command.shortcut ? <kbd>{command.shortcut}</kbd> : null}
                </button>
              ))}
            </section>
          ))}
          {visibleCommands.length === 0 ? <p>No commands match.</p> : null}
        </div>
      </div>
    </div>
  );
}

/** Expands the compact quality badge into publish-readiness details. */
function QualityPopover({ issues, quality }: { issues: CanvasQualityIssue[]; quality: CanvasQualitySnapshot }) {
  return (
    <div className="ap-canvas-editor__quality-popover" role="status">
      <header>
        <strong>{quality.score}</strong>
        <span>{qualityGradeLabel(quality.grade)}</span>
      </header>
      <div>
        <span>{quality.errorCount} error{quality.errorCount === 1 ? '' : 's'}</span>
        <span>{quality.warningCount} warning{quality.warningCount === 1 ? '' : 's'}</span>
      </div>
      <section>
        <strong>Current Output</strong>
        {issues.length > 0 ? (
          <ul>
            {issues.slice(0, 4).map((issue) => (
              <li key={`${issue.severity}:${issue.message}`} data-severity={issue.severity}>{issue.message}</li>
            ))}
          </ul>
        ) : <p>No current quality issues detected.</p>}
      </section>
    </div>
  );
}

/** Converts persisted quality grade ids into compact editor copy. */
function qualityGradeLabel(grade: CanvasQualitySnapshot['grade']): string {
  return grade === 'needs_work' ? 'Needs work' : grade[0]?.toUpperCase() + grade.slice(1);
}

function EditorRail({ editor, slots }: { editor: Editor; slots?: CanvasEditorSlots }) {
  const [active, setActive] = useState<RailPanel | null>(() => isNarrowEditorViewport() ? null : 'blocks');
  const [selected, setSelected] = useState<Component | null>(() => editor.getSelected() ?? null);
  const slot = active ? slots?.[active as keyof CanvasEditorSlots] : null;
  const content = typeof slot === 'function'
    ? slot({
      closeRail() {
        setActive(null);
      },
      insertHtml(html) {
        const selected = editor.getSelected();
        if (selected) {
          selected.append(html);
          return;
        }
        editor.Components.getWrapper()?.append(html);
      },
      insertOrReplaceImage(url, alt = '') {
        const selected = editor.getSelected();
        if (selected && isImageComponent(selected)) {
          selected.addAttributes({ alt, src: url });
          setActive(null);
          return;
        }

        const imageHtml = `<img src="${escapeHtmlAttribute(url)}" alt="${escapeHtmlAttribute(alt)}">`;
        if (selected) {
          selected.append(imageHtml);
          setActive(null);
          return;
        }
        editor.Components.getWrapper()?.append(imageHtml);
        setActive(null);
      },
      selectedIsImage: isImageComponent(selected),
    })
    : slot;
  const fallbackContent = active === 'blocks'
    ? <NativeManagerPanel editor={editor} manager="blocks" />
    : active === 'layers'
      ? <CanvasLayerTreePanel editor={editor} />
      : <DefaultPanel label={railItems.find((item) => item.id === active)?.label ?? active ?? ''} />;

  useEffect(() => {
    const syncSelection = () => setSelected(editor.getSelected() ?? null);
    const openPanel = (panel: RailPanel) => setActive(panel);
    editor.on('component:selected', syncSelection);
    editor.on('component:deselected', syncSelection);
    editor.on('component:update', syncSelection);
    // Inspector actions use this event to reveal matching left-rail tools while
    // keeping the rail implementation decoupled from the right inspector.
    editor.on('canvas:rail:open', openPanel);
    syncSelection();

    return () => {
      editor.off('component:selected', syncSelection);
      editor.off('component:deselected', syncSelection);
      editor.off('component:update', syncSelection);
      editor.off('canvas:rail:open', openPanel);
    };
  }, [editor]);

  return (
    <aside className="ap-canvas-editor__left">
      <nav className="ap-canvas-editor__rail">
        <button type="button" aria-label={active ? 'Collapse sidebar' : 'Expand sidebar'} onClick={() => setActive(active ? null : 'blocks')} title={active ? 'Collapse sidebar' : 'Expand sidebar'}>
          {active ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
        </button>
        {railItems.map((item) => (
          <button key={item.id} type="button" aria-label={item.label} aria-pressed={active === item.id} onClick={() => setActive(active === item.id ? null : item.id)} title={item.label}>
            {item.icon}
          </button>
        ))}
      </nav>
      {active ? <section className="ap-canvas-editor__drawer">{content ?? fallbackContent}</section> : null}
    </aside>
  );
}

/** Starts narrow editor viewports with the canvas visible instead of covered by the drawer. */
function isNarrowEditorViewport(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 720px)').matches;
}

function NativeManagerPanel({ editor, manager }: { editor: Editor; manager: 'blocks' }) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!hostRef.current) return;
    const host = hostRef.current;
    host.innerHTML = '';

    if (manager === 'blocks') {
      const blockManager = editor.BlockManager;
      const rendered = (blockManager as unknown as { render: () => HTMLElement }).render();
      host.appendChild(rendered);
      return;
    }

  }, [editor, manager]);

  return (
    <div className="ap-canvas-editor__native-panel">
      <header className="ap-canvas-editor__native-panel-header">
        <strong>Blocks</strong>
        <span>Drag blocks into the canvas</span>
      </header>
      <div ref={hostRef} className={`ap-canvas-editor__native-${manager}`} />
    </div>
  );
}

/** Canvas-owned layer tree that avoids depending on GrapesJS native layer chrome. */
function CanvasLayerTreePanel({ editor }: { editor: Editor }) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(['wrapper']));
  const [selected, setSelected] = useState<Component | null>(() => editor.getSelected() ?? null);
  const [, forceRender] = useState(0);
  const wrapper = editor.Components.getWrapper();

  useEffect(() => {
    const sync = () => {
      setSelected(editor.getSelected() ?? null);
      forceRender((current) => current + 1);
    };
    editor.on('component:add', sync);
    editor.on('component:remove', sync);
    editor.on('component:update', sync);
    editor.on('component:selected', sync);
    editor.on('component:deselected', sync);

    return () => {
      editor.off('component:add', sync);
      editor.off('component:remove', sync);
      editor.off('component:update', sync);
      editor.off('component:selected', sync);
      editor.off('component:deselected', sync);
    };
  }, [editor]);

  function toggle(component: Component) {
    const id = getLayerComponentKey(component);
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function duplicate(component: Component) {
    const clone = component.clone();
    component.parent()?.append(clone);
    editor.select(clone);
  }

  function remove(component: Component) {
    const parent = component.parent();
    if (!parent) return;
    component.remove();
    editor.select(parent);
  }

  function toggleVisibility(component: Component) {
    if (isLayerHidden(component)) {
      showLayerComponent(component);
    } else {
      hideLayerComponent(component);
    }
    editor.select(component);
    forceRender((current) => current + 1);
  }

  function move(component: Component, direction: 'down' | 'up') {
    const moved = moveLayerComponent(component, direction);
    if (moved) {
      editor.select(moved);
      forceRender((current) => current + 1);
    }
  }

  return (
    <div className="ap-canvas-editor__native-panel">
      <header className="ap-canvas-editor__native-panel-header">
        <strong>Layers</strong>
        <span>Select elements from the component tree</span>
      </header>
      {wrapper ? (
        <div className="ap-canvas-editor__layer-tree" role="tree" aria-label="Canvas layers">
          <CanvasLayerTreeNode
            component={wrapper}
            depth={0}
            expanded={expanded}
            selected={selected}
            onDelete={remove}
            onDuplicate={duplicate}
            onMove={move}
            onSelect={(component) => editor.select(component)}
            onToggle={toggle}
            onToggleVisibility={toggleVisibility}
          />
        </div>
      ) : <div className="ap-canvas-editor__empty-panel">No layer tree is available.</div>}
    </div>
  );
}

function CanvasLayerTreeNode({
  component,
  depth,
  expanded,
  onDelete,
  onDuplicate,
  onMove,
  onSelect,
  onToggle,
  onToggleVisibility,
  selected,
}: {
  component: Component;
  depth: number;
  expanded: Set<string>;
  onDelete: (component: Component) => void;
  onDuplicate: (component: Component) => void;
  onMove: (component: Component, direction: 'down' | 'up') => void;
  onSelect: (component: Component) => void;
  onToggle: (component: Component) => void;
  onToggleVisibility: (component: Component) => void;
  selected: Component | null;
}) {
  const children = getLayerChildren(component);
  const componentKey = getLayerComponentKey(component);
  const isExpanded = expanded.has(componentKey);
  const isSelected = selected === component;
  const isRoot = depth === 0;
  const isHidden = isLayerHidden(component);
  const siblingPosition = getLayerSiblingPosition(component);
  const canMoveUp = !isRoot && siblingPosition.index > 0;
  const canMoveDown = !isRoot && siblingPosition.index >= 0 && siblingPosition.index < siblingPosition.total - 1;

  return (
    <div className="ap-canvas-editor__layer-node" role="treeitem" aria-expanded={children.length > 0 ? isExpanded : undefined} aria-selected={isSelected}>
      <div className="ap-canvas-editor__layer-row" style={{ '--ap-layer-depth': depth } as React.CSSProperties}>
        <button
          type="button"
          className="ap-canvas-editor__layer-toggle"
          disabled={children.length === 0}
          onClick={() => onToggle(component)}
          aria-label={isExpanded ? 'Collapse layer' : 'Expand layer'}
        >
          {children.length > 0 ? isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} /> : null}
        </button>
        <button type="button" className="ap-canvas-editor__layer-select" onClick={() => onSelect(component)}>
          <span>{getLayerComponentName(component)}</span>
          <em>{getLayerComponentMeta(component)}</em>
        </button>
        <div className="ap-canvas-editor__layer-actions" aria-label={`${getLayerComponentName(component)} actions`}>
          <button type="button" disabled={!canMoveUp} aria-label="Move layer up" title="Move layer up" onClick={() => onMove(component, 'up')}>
            <ChevronUp size={12} />
          </button>
          <button type="button" disabled={!canMoveDown} aria-label="Move layer down" title="Move layer down" onClick={() => onMove(component, 'down')}>
            <ChevronDown size={12} />
          </button>
          <button type="button" disabled={isRoot} aria-label={isHidden ? 'Show layer' : 'Hide layer'} title={isHidden ? 'Show layer' : 'Hide layer'} onClick={() => onToggleVisibility(component)}>
            {isHidden ? <EyeOff size={12} /> : <Eye size={12} />}
          </button>
          <button type="button" disabled={isRoot} aria-label="Duplicate layer" title="Duplicate layer" onClick={() => onDuplicate(component)}>
            <Copy size={12} />
          </button>
          <button type="button" disabled={isRoot} aria-label="Delete layer" title="Delete layer" onClick={() => onDelete(component)}>
            <Trash2 size={12} />
          </button>
        </div>
      </div>
      {children.length > 0 && isExpanded ? (
        <div className="ap-canvas-editor__layer-children" role="group">
          {children.map((child) => (
            <CanvasLayerTreeNode
              key={getLayerComponentKey(child)}
              component={child}
              depth={depth + 1}
              expanded={expanded}
              selected={selected}
              onDelete={onDelete}
              onDuplicate={onDuplicate}
              onMove={onMove}
              onSelect={onSelect}
              onToggle={onToggle}
              onToggleVisibility={onToggleVisibility}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

type InspectorTab = 'animation' | 'properties' | 'styles';

/**
 * Owns the right-side editor inspector chrome. GrapesJS still provides the
 * underlying style and trait managers, but Canvas controls the tab structure so
 * layout changes stay independent from editor serialization.
 */
function RightInspector({
  bindingOptions,
  editor,
  onSaveBlock,
}: {
  bindingOptions: CanvasBindingOption[];
  editor: Editor;
  onSaveBlock?: CanvasEditorShellProps['onSaveBlock'];
}) {
  const [selected, setSelected] = useState<Component | null>(() => editor.getSelected() ?? null);
  const [savingBlock, setSavingBlock] = useState(false);
  const [tab, setTab] = useState<InspectorTab>('styles');

  useEffect(() => {
    const sync = () => setSelected(editor.getSelected() ?? null);
    editor.on('component:selected', sync);
    editor.on('component:deselected', sync);
    editor.on('component:update', sync);
    sync();

    return () => {
      editor.off('component:selected', sync);
      editor.off('component:deselected', sync);
      editor.off('component:update', sync);
    };
  }, [editor]);

  function duplicateSelected() {
    const component = editor.getSelected();
    if (!component) return;

    const clone = component.clone();
    component.parent()?.append(clone);
    editor.select(clone);
  }

  function deleteSelected() {
    const component = editor.getSelected();
    if (!component) return;
    component.remove();
  }

  async function saveSelectedAsReusable() {
    const component = editor.getSelected();
    if (!component || !onSaveBlock) return;

    setSavingBlock(true);
    try {
      await onSaveBlock({
        css: editor.getCss() ?? '',
        html: component.toHTML(),
        projectData: component.toJSON() as Record<string, unknown>,
      });
    } finally {
      setSavingBlock(false);
    }
  }

  function openMediaForSelectedImage() {
    const component = editor.getSelected();
    if (!isImageComponent(component)) return;
    editor.trigger('canvas:rail:open', 'media');
  }

  const selectedIsImage = isImageComponent(selected);

  return (
    <aside className="ap-canvas-editor__right">
      <SelectionSummary selected={selected} />
      <div className="ap-canvas-editor__inspector-actions" aria-label="Selection actions">
        <button type="button" title="Replace selected image" onClick={openMediaForSelectedImage} disabled={!selectedIsImage}><ImageIcon size={14} /> <span>Replace Image</span></button>
        <button type="button" title="Save selected element as reusable block" onClick={() => void saveSelectedAsReusable()} disabled={!selected || !onSaveBlock || savingBlock}><Bookmark size={14} /> <span>{savingBlock ? 'Saving...' : 'Save Reusable'}</span></button>
        <button type="button" title="Duplicate selected element" onClick={duplicateSelected} disabled={!selected}><Copy size={14} /> <span>Duplicate</span></button>
        <button type="button" data-variant="danger" title="Delete selected element" onClick={deleteSelected} disabled={!selected}><Trash2 size={14} /> <span>Delete</span></button>
      </div>
      <div className="ap-canvas-editor__inspector-tabs" role="tablist" aria-label="Inspector panels">
        {([
          ['styles', 'Styles', <Paintbrush key="styles" size={14} />],
          ['properties', 'Properties', <ClipboardList key="properties" size={14} />],
          ['animation', 'Animation', <Sparkles key="animation" size={14} />],
        ] as Array<[InspectorTab, string, React.ReactNode]>).map(([id, label, icon]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
            {icon}
            {label}
          </button>
        ))}
      </div>
      {tab === 'styles' ? <NativeStylePanel editor={editor} selected={selected} /> : null}
      {tab === 'properties' ? (
        <section className="ap-canvas-editor__inspector-panel">
          <CanvasPropertiesPanel bindingOptions={bindingOptions} selected={selected} />
          <NativeTraitPanel editor={editor} />
        </section>
      ) : null}
      {tab === 'animation' ? <AnimationPanel selected={selected} /> : null}
    </aside>
  );
}

/** Identifies image-like GrapesJS components for media replacement actions. */
function isImageComponent(component: Component | null | undefined): boolean {
  if (!component) return false;
  const tagName = String(component.get('tagName') ?? '').toLowerCase();
  const type = String(component.get('type') ?? '').toLowerCase();
  return type === 'image' || tagName === 'img';
}

/**
 * Shows the active component identity above the inspector controls. This keeps
 * selection state visible while custom panels replace the stock GrapesJS sidebar.
 */
function SelectionSummary({ selected }: { selected: Component | null }) {
  if (!selected) {
    return (
      <div className="ap-canvas-editor__selection ap-canvas-editor__selection--empty">
        <span className="ap-canvas-editor__selection-icon"><Box size={15} /></span>
        <div>
          <strong><span>No selection</span></strong>
          <span>Select an element on the canvas to edit styles, properties, and animation.</span>
        </div>
      </div>
    );
  }

  const tagName = selected.get('tagName') as string | undefined;
  const type = selected.get('type') as string | undefined;
  const componentId = selected.getId();
  const displayName = type || tagName || 'Component';
  const classList = getComponentClassNames(selected).slice(0, 2);
  const detail = [
    componentId ? `#${componentId}` : null,
    tagName ? `<${tagName}>` : null,
    classList.length > 0 ? `.${classList.join(' .')}` : null,
  ].filter(Boolean).join(' ');

  return (
    <div className="ap-canvas-editor__selection">
      <span className="ap-canvas-editor__selection-icon"><Box size={15} /></span>
      <div>
        <strong><span>{displayName}</span><em>Selected</em></strong>
        <span>{detail || 'Selected component'}</span>
      </div>
    </div>
  );
}

/**
 * Mounts GrapesJS Style Manager into the Canvas inspector. The manager is still
 * authoritative for style serialization; Canvas only changes where it renders.
 */
function NativeStylePanel({ editor, selected }: { editor: Editor; selected: Component | null }) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!hostRef.current) return;
    const styleManager = editor.StyleManager;
    styleManager.getConfig().appendTo = hostRef.current;
    (styleManager as unknown as { render: () => void }).render();
  }, [editor]);

  return (
    <section className="ap-canvas-editor__inspector-panel">
      <CanvasQuickStylePanel editor={editor} selected={selected} />
      {selected ? <div className="ap-canvas-editor__panel-label">Advanced Styles</div> : null}
      <div ref={hostRef} className={selected ? undefined : 'ap-canvas-editor__native-advanced--hidden'} />
    </section>
  );
}

type CanvasStyleField = {
  label: string;
  name: string;
  placeholder?: string;
  type?: 'color' | 'segmented' | 'select' | 'text';
  values?: Array<{ label: string; value: string }>;
};

type CanvasStyleScope = 'base' | 'mobile' | 'tablet';

const canvasStyleScopeMedia: Record<Exclude<CanvasStyleScope, 'base'>, string> = {
  mobile: '(max-width: 480px)',
  tablet: '(min-width: 481px) and (max-width: 992px)',
};

const canvasTypographyFields: CanvasStyleField[] = [
  { label: 'Color', name: 'color', type: 'color' },
  { label: 'Font size', name: 'font-size', placeholder: '16px' },
  { label: 'Font weight', name: 'font-weight', placeholder: '400' },
  { label: 'Line height', name: 'line-height', placeholder: '1.5' },
  { label: 'Letter spacing', name: 'letter-spacing', placeholder: '0' },
  {
    label: 'Text align',
    name: 'text-align',
    type: 'segmented',
    values: [
      { label: 'Default', value: '' },
      { label: 'Left', value: 'left' },
      { label: 'Center', value: 'center' },
      { label: 'Right', value: 'right' },
      { label: 'Justify', value: 'justify' },
    ],
  },
];

const canvasLayoutFields: CanvasStyleField[] = [
  {
    label: 'Display',
    name: 'display',
    type: 'segmented',
    values: [
      { label: 'Default', value: '' },
      { label: 'Block', value: 'block' },
      { label: 'Flex', value: 'flex' },
      { label: 'Grid', value: 'grid' },
      { label: 'Inline block', value: 'inline-block' },
      { label: 'None', value: 'none' },
    ],
  },
  { label: 'Width', name: 'width', placeholder: '100%' },
  { label: 'Height', name: 'height', placeholder: 'auto' },
  { label: 'Gap', name: 'gap', placeholder: '16px' },
];

const canvasFlexFields: CanvasStyleField[] = [
  {
    label: 'Direction',
    name: 'flex-direction',
    type: 'segmented',
    values: [
      { label: 'Default', value: '' },
      { label: 'Row', value: 'row' },
      { label: 'Column', value: 'column' },
      { label: 'Row reverse', value: 'row-reverse' },
      { label: 'Column reverse', value: 'column-reverse' },
    ],
  },
  {
    label: 'Justify',
    name: 'justify-content',
    type: 'segmented',
    values: [
      { label: 'Default', value: '' },
      { label: 'Start', value: 'flex-start' },
      { label: 'Center', value: 'center' },
      { label: 'End', value: 'flex-end' },
      { label: 'Between', value: 'space-between' },
      { label: 'Around', value: 'space-around' },
    ],
  },
  {
    label: 'Align',
    name: 'align-items',
    type: 'segmented',
    values: [
      { label: 'Default', value: '' },
      { label: 'Start', value: 'flex-start' },
      { label: 'Center', value: 'center' },
      { label: 'End', value: 'flex-end' },
      { label: 'Stretch', value: 'stretch' },
    ],
  },
];

const canvasAppearanceFields: CanvasStyleField[] = [
  { label: 'Background', name: 'background-color', type: 'color' },
  { label: 'Radius', name: 'border-radius', placeholder: '8px' },
  { label: 'Shadow', name: 'box-shadow', placeholder: '0 8px 24px rgba(0,0,0,.12)' },
  { label: 'Opacity', name: 'opacity', placeholder: '1' },
];

const boxSides = [
  { label: 'Top', suffix: 'top' },
  { label: 'Right', suffix: 'right' },
  { label: 'Bottom', suffix: 'bottom' },
  { label: 'Left', suffix: 'left' },
] as const;

const canvasQuickStyleProperties = [
  ...canvasTypographyFields.map((field) => field.name),
  ...canvasLayoutFields.map((field) => field.name),
  ...canvasFlexFields.map((field) => field.name),
  ...canvasAppearanceFields.map((field) => field.name),
  ...boxSides.flatMap((side) => [`margin-${side.suffix}`, `padding-${side.suffix}`, `border-${side.suffix}-width`]),
  'border-color',
  'border-style',
];

/**
 * Provides Canvas-owned style controls for high-frequency editing tasks while
 * keeping GrapesJS Style Manager below for full plugin and custom CSS coverage.
 */
function CanvasQuickStylePanel({ editor, selected }: { editor: Editor; selected: Component | null }) {
  const [, forceRender] = useState(0);
  const [scope, setScope] = useState<CanvasStyleScope>('base');
  const [styleClassName, setStyleClassName] = useState('');
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    appearance: true,
    border: false,
    flex: true,
    layout: true,
    margin: false,
    padding: false,
    typography: true,
  });

  function isGroupOpen(id: string) {
    return openGroups[id] ?? true;
  }

  function toggleGroup(id: string) {
    setOpenGroups((current) => ({ ...current, [id]: !(current[id] ?? true) }));
  }

  if (!selected) {
    return (
      <div className="ap-canvas-editor__quick-styles">
        <div className="ap-canvas-editor__empty-panel">Select an element to edit styles.</div>
      </div>
    );
  }

  const component = selected;
  const classNames = getComponentClassNames(component);
  const activeClassName = classNames.includes(styleClassName) ? styleClassName : classNames[0] ?? '';
  const usesClassRule = Boolean(activeClassName);
  const baseRuleStyles = activeClassName ? getClassRuleStyles(editor, activeClassName, 'base') : {};
  const tabletStyles = activeClassName ? getClassRuleStyles(editor, activeClassName, 'tablet') : {};
  const mobileStyles = activeClassName ? getClassRuleStyles(editor, activeClassName, 'mobile') : {};
  const styles = scope === 'base'
    ? usesClassRule ? { ...getDisplayedComponentStyles(component), ...baseRuleStyles } : getDisplayedComponentStyles(component)
    : scope === 'tablet' ? tabletStyles : mobileStyles;
  const scopedStyleCount = scope === 'base'
    ? Object.keys(usesClassRule ? baseRuleStyles : {}).filter((key) => canvasQuickStyleProperties.includes(key)).length
    : Object.keys(styles).filter((key) => canvasQuickStyleProperties.includes(key)).length;
  const overrideCounts = {
    base: Object.keys(usesClassRule ? baseRuleStyles : {}).filter((key) => canvasQuickStyleProperties.includes(key)).length,
    mobile: Object.keys(mobileStyles).length,
    tablet: Object.keys(tabletStyles).length,
  };

  function setStyle(name: string, value: string) {
    if (!activeClassName) return;
    setClassRuleStyle(editor, activeClassName, scope, name, value);
    forceRender((current) => current + 1);
  }

  function resetScopeStyles() {
    if (activeClassName) {
      resetClassRuleStyles(editor, activeClassName, scope);
      forceRender((current) => current + 1);
    }
  }

  function createStyleClass() {
    const nextClass = getSuggestedStyleClassName(component);
    component.addClass(nextClass);
    setStyleClassName(nextClass);
    forceRender((current) => current + 1);
  }

  return (
    <div className="ap-canvas-editor__quick-styles">
      <StyleScopeControl counts={overrideCounts} scope={scope} onChange={setScope} />
      <StyleTargetControl
        classNames={classNames}
        selectedClassName={activeClassName}
        onChange={setStyleClassName}
      />
      {!activeClassName ? (
        <div className="ap-canvas-editor__style-notice">
          <span>Add a class before creating styles. Canvas quick styles write reusable class rules instead of element-only styles.</span>
          <button type="button" onClick={createStyleClass}>Create Class</button>
        </div>
      ) : null}
      <div className="ap-canvas-editor__style-overview">
        <span>{scope === 'base' ? 'Base styles' : `${scope[0]?.toUpperCase()}${scope.slice(1)} overrides`} · {scopedStyleCount}</span>
        <button type="button" disabled={scopedStyleCount === 0} onClick={resetScopeStyles}>Reset Scope</button>
      </div>
      <StyleFieldGroup fields={canvasTypographyFields} id="typography" open={isGroupOpen('typography')} styles={styles} title="Typography" onChange={setStyle} onToggle={toggleGroup} />
      <StyleFieldGroup fields={canvasLayoutFields} id="layout" open={isGroupOpen('layout')} styles={styles} title="Layout" onChange={setStyle} onToggle={toggleGroup} />
      <BoxSideStyleGroup baseName="margin" id="margin" label="Margin" open={isGroupOpen('margin')} styles={styles} onChange={setStyle} onToggle={toggleGroup} />
      <BoxSideStyleGroup baseName="padding" id="padding" label="Padding" open={isGroupOpen('padding')} styles={styles} onChange={setStyle} onToggle={toggleGroup} />
      {styleValueToString(styles.display) === 'flex' ? <StyleFieldGroup fields={canvasFlexFields} id="flex" open={isGroupOpen('flex')} styles={styles} title="Flex" onChange={setStyle} onToggle={toggleGroup} /> : null}
      <BorderSideStyleGroup id="border" open={isGroupOpen('border')} styles={styles} onChange={setStyle} onToggle={toggleGroup} />
      <StyleFieldGroup fields={canvasAppearanceFields} id="appearance" open={isGroupOpen('appearance')} styles={styles} title="Appearance" onChange={setStyle} onToggle={toggleGroup} />
    </div>
  );
}

/** Lets merchants switch the quick style controls between base/tablet/mobile. */
function StyleScopeControl({
  counts = { base: 0, mobile: 0, tablet: 0 },
  onChange,
  scope,
}: {
  counts?: Record<CanvasStyleScope, number>;
  onChange: (scope: CanvasStyleScope) => void;
  scope: CanvasStyleScope;
}) {
  return (
    <div className="ap-canvas-editor__style-scope" role="group" aria-label="Style device scope">
      {([
        ['base', 'Base'],
        ['tablet', 'Tablet'],
        ['mobile', 'Mobile'],
      ] as Array<[CanvasStyleScope, string]>).map(([id, label]) => (
        <button key={id} type="button" aria-pressed={scope === id} onClick={() => onChange(id)}>
          <span>{label}</span>
          {counts[id] > 0 ? <em>{counts[id]}</em> : null}
        </button>
      ))}
    </div>
  );
}

/** Chooses the CSS selector that quick style edits should update. */
function StyleTargetControl({
  classNames,
  onChange,
  selectedClassName,
}: {
  classNames: string[];
  onChange: (className: string) => void;
  selectedClassName: string;
}) {
  return (
    <label className="ap-canvas-editor__style-target">
      <span>Style target</span>
      <select value={selectedClassName} onChange={(event) => onChange(event.target.value)}>
        {classNames.length > 0 ? classNames.map((className) => (
          <option key={className} value={className}>.{className}</option>
        )) : <option value="">Add a class to style</option>}
      </select>
    </label>
  );
}

/**
 * Edits CSS box-model side values as individual properties. This avoids
 * ambiguous shorthand parsing and keeps each field easy to clear independently.
 */
function BoxSideStyleGroup({
  baseName,
  id,
  label,
  onToggle,
  onChange,
  open,
  styles,
}: {
  baseName: 'margin' | 'padding';
  id: string;
  label: string;
  onChange: (name: string, value: string) => void;
  onToggle: (id: string) => void;
  open: boolean;
  styles: Record<string, unknown>;
}) {
  return (
    <div className="ap-canvas-editor__style-group">
      <StyleGroupHeader count={countActiveBoxSideStyles(styles, baseName)} id={id} open={open} title={label} onToggle={onToggle} />
      {open ? (
        <div className="ap-canvas-editor__side-grid" aria-label={`${label} sides`}>
          {boxSides.map((side) => {
            const property = `${baseName}-${side.suffix}`;
            return (
              <label key={property} className="ap-canvas-editor__style-field">
                <span>{side.label}</span>
                <input value={styleValueToString(styles[property])} onChange={(event) => onChange(property, event.target.value)} placeholder="0" />
              </label>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Provides border controls per side plus shared style/color helpers. Border
 * width is side-specific, while style and color map to normal CSS properties.
 */
function BorderSideStyleGroup({
  id,
  onChange,
  onToggle,
  open,
  styles,
}: {
  id: string;
  onChange: (name: string, value: string) => void;
  onToggle: (id: string) => void;
  open: boolean;
  styles: Record<string, unknown>;
}) {
  const borderColor = styleValueToString(styles['border-color']);

  return (
    <div className="ap-canvas-editor__style-group">
      <StyleGroupHeader count={countActiveBorderStyles(styles)} id={id} open={open} title="Border" onToggle={onToggle} />
      {open ? (
        <>
          <div className="ap-canvas-editor__style-grid">
            <label className="ap-canvas-editor__style-field ap-canvas-editor__style-field--wide">
              <span>Style</span>
              <select value={styleValueToString(styles['border-style'])} onChange={(event) => onChange('border-style', event.target.value)}>
                <option value="">Default</option>
                <option value="solid">Solid</option>
                <option value="dashed">Dashed</option>
                <option value="dotted">Dotted</option>
                <option value="double">Double</option>
                <option value="none">None</option>
              </select>
            </label>
            <label className="ap-canvas-editor__style-field ap-canvas-editor__style-field--wide">
              <span>Color</span>
              <div className="ap-canvas-editor__color-field">
                <input aria-label="Border color swatch" type="color" value={toColorInputValue(borderColor)} onChange={(event) => onChange('border-color', event.target.value)} />
                <input aria-label="Border color" value={borderColor} onChange={(event) => onChange('border-color', event.target.value)} placeholder="#d1d5db" />
              </div>
            </label>
          </div>
          <div className="ap-canvas-editor__side-grid" aria-label="Border widths">
            {boxSides.map((side) => {
              const property = `border-${side.suffix}-width`;
              return (
                <label key={property} className="ap-canvas-editor__style-field">
                  <span>{side.label}</span>
                  <input value={styleValueToString(styles[property])} onChange={(event) => onChange(property, event.target.value)} placeholder="0" />
                </label>
              );
            })}
          </div>
        </>
      ) : null}
    </div>
  );
}

/**
 * Renders a compact group of style controls that directly map to CSS property
 * names, so style serialization remains GrapesJS-native.
 */
function StyleFieldGroup({
  fields,
  id,
  onChange,
  onToggle,
  open,
  styles,
  title,
}: {
  fields: CanvasStyleField[];
  id: string;
  onChange: (name: string, value: string) => void;
  onToggle: (id: string) => void;
  open: boolean;
  styles: Record<string, unknown>;
  title: string;
}) {
  return (
    <div className="ap-canvas-editor__style-group">
      <StyleGroupHeader count={countActiveStyleFields(styles, fields)} id={id} open={open} title={title} onToggle={onToggle} />
      {open ? (
        <div className="ap-canvas-editor__style-grid">
          {fields.map((field) => (
            <label key={field.name} className={field.type === 'select' || field.type === 'segmented' ? 'ap-canvas-editor__style-field ap-canvas-editor__style-field--wide' : 'ap-canvas-editor__style-field'}>
              <span>{field.label}</span>
              <StyleFieldInput field={field} value={styleValueToString(styles[field.name])} onChange={(value) => onChange(field.name, value)} />
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Renders a compact disclosure header for dense inspector style groups. */
function StyleGroupHeader({ count, id, onToggle, open, title }: { count?: number; id: string; onToggle: (id: string) => void; open: boolean; title: string }) {
  return (
    <button type="button" className="ap-canvas-editor__style-group-header" aria-expanded={open} onClick={() => onToggle(id)}>
      <span>
        {title}
        {count ? <em>{count}</em> : null}
      </span>
      <ChevronDown size={14} />
    </button>
  );
}

/**
 * Chooses the smallest useful control for a CSS property without changing how
 * GrapesJS stores the resulting inline component styles.
 */
function StyleFieldInput({ field, onChange, value }: { field: CanvasStyleField; onChange: (value: string) => void; value: string }) {
  if (field.type === 'segmented') {
    return (
      <div className="ap-canvas-editor__style-button-group">
        {(field.values ?? []).map((item) => (
          <button key={item.value} type="button" aria-pressed={value === item.value} onClick={() => onChange(item.value)}>
            {item.label}
          </button>
        ))}
      </div>
    );
  }

  if (field.type === 'select') {
    return (
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {(field.values ?? []).map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
      </select>
    );
  }

  if (field.type === 'color') {
    return (
      <div className="ap-canvas-editor__color-field">
        <input aria-label={`${field.label} color`} type="color" value={toColorInputValue(value)} onChange={(event) => onChange(event.target.value)} />
        <input aria-label={field.label} value={value} onChange={(event) => onChange(event.target.value)} placeholder="#111827" />
      </div>
    );
  }

  return <input value={value} onChange={(event) => onChange(event.target.value)} placeholder={field.placeholder} />;
}

/** Counts non-empty values in a style field group for compact inspector badges. */
function countActiveStyleFields(styles: Record<string, unknown>, fields: CanvasStyleField[]): number {
  return fields.filter((field) => styleValueToString(styles[field.name]).trim()).length;
}

/** Counts active margin or padding side values without relying on CSS shorthands. */
function countActiveBoxSideStyles(styles: Record<string, unknown>, baseName: 'margin' | 'padding'): number {
  return boxSides.filter((side) => styleValueToString(styles[`${baseName}-${side.suffix}`]).trim()).length;
}

/** Counts the side width plus shared border controls shown in the quick panel. */
function countActiveBorderStyles(styles: Record<string, unknown>): number {
  return [
    'border-style',
    'border-color',
    ...boxSides.map((side) => `border-${side.suffix}-width`),
  ].filter((property) => styleValueToString(styles[property]).trim()).length;
}

/**
 * Mounts GrapesJS Trait Manager after Canvas-owned common fields. Native traits
 * remain available for plugin/component-specific properties that Canvas does not
 * know how to model directly.
 */
function NativeTraitPanel({ editor }: { editor: Editor }) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!hostRef.current) return;
    editor.TraitManager.getConfig().appendTo = hostRef.current;
    (editor.TraitManager as unknown as { render: () => void }).render();
  }, [editor]);

  return (
    <section className="ap-canvas-editor__native-traits">
      <div className="ap-canvas-editor__panel-heading">
        <span>Native Traits</span>
        <em>Component-specific fields</em>
      </div>
      <div ref={hostRef} />
    </section>
  );
}

/**
 * Provides first-party fields for common HTML attributes and accessibility data.
 * These fields intentionally write attributes directly so they work across core
 * GrapesJS components and optional plugin components without custom trait setup.
 */
function CanvasPropertiesPanel({ bindingOptions, selected }: { bindingOptions: CanvasBindingOption[]; selected: Component | null }) {
  const [, forceRender] = useState(0);
  const [classDraft, setClassDraft] = useState('');

  if (!selected) {
    return <div className="ap-canvas-editor__empty-panel">Select an element to edit common properties.</div>;
  }

  const component = selected;
  const attributes = component.getAttributes();
  const tagName = String(component.get('tagName') ?? '').toLowerCase();
  const type = String(component.get('type') ?? '').toLowerCase();
  const isImage = type === 'image' || tagName === 'img';
  const isLink = type === 'link' || tagName === 'a';
  const classNames = getComponentClassNames(component);
  const bindingKind = String(attributes['data-ap-binding-kind'] ?? '');
  const bindingRef = String(attributes['data-ap-binding-ref'] ?? '');
  const activeBindingOptions = bindingOptions.filter((option) => option.kind === bindingKind);
  const selectedBindingOption = activeBindingOptions.find((option) => option.ref === bindingRef) ?? null;

  function refresh() {
    forceRender((current) => current + 1);
  }

  function setAttribute(name: string, value: string) {
    if (!value.trim()) {
      component.removeAttributes(name);
      refresh();
      return;
    }

    component.addAttributes({ [name]: value });
    refresh();
  }

  function setCheckedAttribute(name: string, checked: boolean, value: string) {
    if (!checked) {
      component.removeAttributes(name);
      refresh();
      return;
    }

    component.addAttributes({ [name]: value });
    refresh();
  }

  function addClassName() {
    const nextClass = normalizeClassName(classDraft);
    if (!nextClass || classNames.includes(nextClass)) return;
    component.addClass(nextClass);
    setClassDraft('');
    refresh();
  }

  function removeClassName(className: string) {
    component.removeClass(className);
    refresh();
  }

  function clearBindingDetails() {
    component.removeAttributes('data-ap-binding-ref');
    component.removeAttributes('data-ap-binding-label');
    component.removeAttributes('data-ap-binding-url');
  }

  function applyBindingOption(option: CanvasBindingOption) {
    component.addAttributes({
      'data-ap-binding-kind': option.kind,
      'data-ap-binding-label': option.label,
      'data-ap-binding-ref': option.ref,
      ...(option.url ? { 'data-ap-binding-url': option.url } : {}),
    });

    if (!option.url) component.removeAttributes('data-ap-binding-url');
    if (isLink && option.url) component.addAttributes({ href: option.url });
    if (isImage) component.addAttributes({ alt: option.label });
    if (isTextLikeComponent(type, tagName)) component.components(escapeHtmlText(option.label));
    refresh();
  }

  return (
    <section className="ap-canvas-editor__properties-panel">
      <div className="ap-canvas-editor__panel-heading">
        <span>Common</span>
        <em>HTML attributes</em>
      </div>
      <label>
        <span>Element ID</span>
        <input value={String(attributes.id ?? '')} onChange={(event) => setAttribute('id', event.target.value)} placeholder="section-hero" />
      </label>
      <label>
        <span>Title</span>
        <input value={String(attributes.title ?? '')} onChange={(event) => setAttribute('title', event.target.value)} placeholder="Tooltip title" />
      </label>
      <label>
        <span>ARIA label</span>
        <input value={String(attributes['aria-label'] ?? '')} onChange={(event) => setAttribute('aria-label', event.target.value)} placeholder="Accessible label" />
      </label>
      <div className="ap-canvas-editor__panel-heading">
        <span>Classes</span>
        <em>Reusable styling hooks</em>
      </div>
      <div className="ap-canvas-editor__class-editor">
        <div className="ap-canvas-editor__class-list" aria-label="Selected element classes">
          {classNames.length > 0 ? classNames.map((className) => (
            <button key={className} type="button" onClick={() => removeClassName(className)} title={`Remove .${className}`}>
              <span>.{className}</span>
              <X size={12} />
            </button>
          )) : <p>No classes on this element.</p>}
        </div>
        <label>
          <span>Add class</span>
          <div className="ap-canvas-editor__class-add">
            <input
              value={classDraft}
              onChange={(event) => setClassDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addClassName();
                }
              }}
              placeholder="hero-section"
            />
            <button type="button" onClick={addClassName} disabled={!normalizeClassName(classDraft)}>Add</button>
          </div>
        </label>
      </div>
      <div className="ap-canvas-editor__panel-heading">
        <span>Catalog Binding</span>
        <em>Static BigCommerce reference</em>
      </div>
      <label>
        <span>Entity type</span>
        <select
          value={bindingKind}
          onChange={(event) => {
            setAttribute('data-ap-binding-kind', event.target.value);
            clearBindingDetails();
            refresh();
          }}
        >
          <option value="">None</option>
          <option value="product">Product</option>
          <option value="category">Category</option>
          <option value="blog_post">Blog post</option>
          <option value="brand">Brand</option>
        </select>
      </label>
      {activeBindingOptions.length > 0 ? (
        <label>
          <span>Entity</span>
          <select
            value={bindingRef}
            onChange={(event) => {
              const option = activeBindingOptions.find((item) => item.ref === event.target.value);
              if (option) {
                applyBindingOption(option);
                return;
              }
              clearBindingDetails();
              refresh();
            }}
          >
            <option value="">Select entity</option>
            {activeBindingOptions.map((option) => <option key={`${option.kind}:${option.ref}`} value={option.ref}>{option.label}</option>)}
          </select>
        </label>
      ) : (
        <label>
          <span>Entity ID</span>
          <input value={String(attributes['data-ap-binding-ref'] ?? '')} onChange={(event) => setAttribute('data-ap-binding-ref', event.target.value)} placeholder={bindingKind ? 'BigCommerce ID' : 'Select a type first'} />
        </label>
      )}
      {selectedBindingOption ? (
        <div className="ap-canvas-editor__binding-preview">
          <span>{selectedBindingOption.url ?? 'No storefront URL available'}</span>
          <button type="button" onClick={() => applyBindingOption(selectedBindingOption)}>Apply entity content</button>
        </div>
      ) : null}
      <div className="ap-canvas-editor__panel-heading">
        <span>Responsive Visibility</span>
        <em>Hide this element per device</em>
      </div>
      <label className="ap-canvas-editor__checkbox-row">
        <input
          checked={attributes['data-ap-hide-desktop'] === 'true'}
          type="checkbox"
          onChange={(event) => setCheckedAttribute('data-ap-hide-desktop', event.target.checked, 'true')}
        />
        <span>Hide on desktop</span>
      </label>
      <label className="ap-canvas-editor__checkbox-row">
        <input
          checked={attributes['data-ap-hide-tablet'] === 'true'}
          type="checkbox"
          onChange={(event) => setCheckedAttribute('data-ap-hide-tablet', event.target.checked, 'true')}
        />
        <span>Hide on tablet</span>
      </label>
      <label className="ap-canvas-editor__checkbox-row">
        <input
          checked={attributes['data-ap-hide-mobile'] === 'true'}
          type="checkbox"
          onChange={(event) => setCheckedAttribute('data-ap-hide-mobile', event.target.checked, 'true')}
        />
        <span>Hide on mobile</span>
      </label>
      {isLink ? (
        <>
          <div className="ap-canvas-editor__panel-heading">
            <span>Link</span>
            <em>Navigation behavior</em>
          </div>
          <label>
            <span>URL</span>
            <input value={String(attributes.href ?? '')} onChange={(event) => setAttribute('href', event.target.value)} placeholder="https://example.com" />
          </label>
          <label className="ap-canvas-editor__checkbox-row">
            <input
              checked={attributes.target === '_blank'}
              type="checkbox"
              onChange={(event) => {
                setCheckedAttribute('target', event.target.checked, '_blank');
                setCheckedAttribute('rel', event.target.checked, 'noopener noreferrer');
              }}
            />
            <span>Open in new tab</span>
          </label>
        </>
      ) : null}
      {isImage ? (
        <>
          <div className="ap-canvas-editor__panel-heading">
            <span>Image</span>
            <em>Source and accessibility</em>
          </div>
          <label>
            <span>Source</span>
            <input value={String(attributes.src ?? '')} onChange={(event) => setAttribute('src', event.target.value)} placeholder="https://..." />
          </label>
          <label>
            <span>Alt text</span>
            <input value={String(attributes.alt ?? '')} onChange={(event) => setAttribute('alt', event.target.value)} placeholder="Describe the image" />
          </label>
        </>
      ) : null}
    </section>
  );
}

/**
 * Edits Canvas-owned animation attributes and CSS variables. Publish can then
 * detect these attributes and include the runtime/CSS only for projects that use
 * animation features.
 */
function AnimationPanel({ selected }: { selected: Component | null }) {
  const [, forceRender] = useState(0);

  if (!selected) {
    return <div className="ap-canvas-editor__empty-panel">Select an element to configure animation.</div>;
  }

  const component = selected;
  const attributes = component.getAttributes();
  const styles = component.getStyle();
  const animation = String(attributes['data-ap-animation'] ?? '');
  const trigger = String(attributes['data-ap-animation-trigger'] ?? 'load');
  const duration = String(styles['--ap-anim-duration'] ?? '0.6s');
  const delay = String(styles['--ap-anim-delay'] ?? '0s');
  const easing = String(styles['--ap-anim-easing'] ?? 'ease-out');

  function refresh() {
    forceRender((current) => current + 1);
  }

  function setAnimation(value: string) {
    if (!value) {
      component.removeAttributes('data-ap-animation');
      component.removeAttributes('data-ap-animation-trigger');
      component.removeStyle('--ap-anim-duration');
      component.removeStyle('--ap-anim-delay');
      component.removeStyle('--ap-anim-easing');
      refresh();
      return;
    }

    component.addAttributes({
      'data-ap-animation': value,
      'data-ap-animation-trigger': trigger || 'load',
    });
    component.addStyle({
      '--ap-anim-delay': delay || '0s',
      '--ap-anim-duration': duration || '0.6s',
      '--ap-anim-easing': easing || 'ease-out',
    });
    refresh();
  }

  function setAttribute(name: string, value: string) {
    component.addAttributes({ [name]: value });
    refresh();
  }

  function setStyle(name: string, value: string) {
    component.addStyle({ [name]: value });
    refresh();
  }

  return (
    <section className="ap-canvas-editor__animation-panel">
      <div className="ap-canvas-editor__panel-heading">
        <span>Motion</span>
        <em>Published as Canvas animation attributes</em>
      </div>
      <label>
        <span>Preset</span>
        <select value={animation} onChange={(event) => setAnimation(event.target.value)}>
          <option value="">None</option>
          {ANIMATION_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.label}</option>)}
        </select>
      </label>
      <label>
        <span>Trigger</span>
        <select value={trigger} disabled={!animation} onChange={(event) => setAttribute('data-ap-animation-trigger', event.target.value)}>
          <option value="load">On load</option>
          <option value="scroll">On scroll</option>
        </select>
      </label>
      <label>
        <span>Duration</span>
        <input value={duration} disabled={!animation} onChange={(event) => setStyle('--ap-anim-duration', event.target.value)} placeholder="0.6s" />
      </label>
      <label>
        <span>Delay</span>
        <input value={delay} disabled={!animation} onChange={(event) => setStyle('--ap-anim-delay', event.target.value)} placeholder="0s" />
      </label>
      <label>
        <span>Easing</span>
        <select value={easing} disabled={!animation} onChange={(event) => setStyle('--ap-anim-easing', event.target.value)}>
          {ANIMATION_EASINGS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
    </section>
  );
}

function DefaultPanel({ label }: { label: string }) {
  return <div className="ap-canvas-editor__empty-panel">{label}</div>;
}

/** Keeps color inputs controlled even when CSS stores named, empty, or rgb colors. */
function toColorInputValue(value: string): string {
  return /^#[0-9a-f]{6}$/i.test(value) ? value : '#000000';
}

/** Converts GrapesJS style values into editable scalar strings for Canvas fields. */
function styleValueToString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Safely reads component class names across GrapesJS string/model return shapes. */
function getComponentClassNames(component: Component): string[] {
  return (component.getClasses() as unknown[])
    .map((item: unknown) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object' && 'get' in item && typeof (item as { get: (key: string) => unknown }).get === 'function') {
        return String((item as { get: (key: string) => unknown }).get('name') ?? '');
      }
      return '';
    })
    .map((item) => item.trim())
    .filter(Boolean);
}

/** Normalizes merchant-entered class hooks to CSS class-token-safe values. */
function normalizeClassName(value: string): string {
  return value.trim().replace(/^\.+/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
}

/**
 * Reads class/computed styles for display while preserving GrapesJS inline
 * styles as the write target. This keeps refreshed selections from looking
 * blank when styles come from classes or loaded CSS.
 */
function getDisplayedComponentStyles(component: Component): Record<string, unknown> {
  const displayed: Record<string, string> = {};
  const element = component.getEl();
  if (element && typeof window !== 'undefined') {
    const computed = window.getComputedStyle(element);
    for (const property of canvasQuickStyleProperties) {
      const value = computed.getPropertyValue(property).trim();
      if (value) displayed[property] = value;
    }
  }

  return {
    ...displayed,
    ...(component.getStyle() as Record<string, unknown>),
  };
}

/** Reads quick-style declarations from GrapesJS CSS Composer class rules. */
function getClassRuleStyles(editor: Editor, className: string, scope: CanvasStyleScope): Record<string, unknown> {
  const rule = getClassRule(editor, className, scope);
  if (!rule || typeof rule.getStyle !== 'function') return {};
  return rule.getStyle() as Record<string, unknown>;
}

/** Writes class-based quick styles, including tablet/mobile media-query rules. */
function setClassRuleStyle(editor: Editor, className: string, scope: CanvasStyleScope, property: string, value: string) {
  const styles = { ...getClassRuleStyles(editor, className, scope) } as Record<string, string>;
  if (!value.trim()) {
    delete styles[property];
  } else {
    styles[property] = value;
  }

  setClassRuleStyles(editor, className, scope, styles);
}

/** Clears the quick-style fields owned by Canvas from a class rule. */
function resetClassRuleStyles(editor: Editor, className: string, scope: CanvasStyleScope) {
  const styles = { ...getClassRuleStyles(editor, className, scope) };
  for (const property of canvasQuickStyleProperties) delete styles[property];
  setClassRuleStyles(editor, className, scope, styles as Record<string, string>);
}

/** Returns a GrapesJS CSS rule for the class/scope pair when one exists. */
function getClassRule(editor: Editor, className: string, scope: CanvasStyleScope): { getStyle?: () => unknown } | null {
  const cssComposer = editor.CssComposer as unknown as {
    getRule: (selector: string, options?: Record<string, string>) => { getStyle?: () => unknown } | null;
  };
  return cssComposer.getRule(`.${className}`, cssRuleOptions(scope));
}

/** Upserts a GrapesJS CSS rule for the class/scope pair. */
function setClassRuleStyles(editor: Editor, className: string, scope: CanvasStyleScope, styles: Record<string, string>) {
  const cssComposer = editor.CssComposer as unknown as {
    setRule: (selector: string, styles: Record<string, string>, options?: Record<string, string>) => void;
  };
  cssComposer.setRule(`.${className}`, styles, cssRuleOptions(scope));
}

/** Converts Canvas style scopes to GrapesJS CSS Composer media-rule options. */
function cssRuleOptions(scope: CanvasStyleScope): Record<string, string> | undefined {
  if (scope === 'base') return undefined;
  return {
    atRuleParams: canvasStyleScopeMedia[scope],
    atRuleType: 'media',
  };
}

/** Safely lists child components across GrapesJS collection implementations. */
function getLayerChildren(component: Component): Component[] {
  const collection = component.components() as unknown as { models?: Component[]; toArray?: () => Component[] };
  if (Array.isArray(collection.models)) return collection.models;
  if (typeof collection.toArray === 'function') return collection.toArray();
  return [];
}

/** Builds a stable React key for GrapesJS components that may not have ids. */
function getLayerComponentKey(component: Component): string {
  const candidate = component as Component & { cid?: string };
  return candidate.cid ?? String(component.getId?.() ?? component.getAttributes().id ?? component.get('tagName') ?? 'component');
}

/** Returns the merchant-readable name shown in the layer tree. */
function getLayerComponentName(component: Component): string {
  const named = component as Component & { getName?: () => string };
  const name = typeof named.getName === 'function' ? named.getName() : '';
  if (name.trim()) return name;

  const tagName = String(component.get('tagName') ?? '').toLowerCase();
  if (!tagName) return 'Canvas root';
  return tagName;
}

/** Returns compact id/class metadata for scanning nested layers. */
function getLayerComponentMeta(component: Component): string {
  const attributes = component.getAttributes();
  const id = String(attributes.id ?? '').trim();
  const classNames = getComponentClassNames(component);
  if (id) return `#${id}`;
  if (classNames.length > 0) return `.${classNames.slice(0, 2).join('.')}`;
  return String(component.get('type') ?? component.get('tagName') ?? 'component');
}

/** Returns the component's index inside its parent's children. */
function getLayerSiblingPosition(component: Component): { index: number; total: number } {
  const parent = component.parent();
  if (!parent) return { index: -1, total: 0 };
  const siblings = getLayerChildren(parent);
  return { index: siblings.indexOf(component), total: siblings.length };
}

/** Reorders a component within its current parent. */
function moveLayerComponent(component: Component, direction: 'down' | 'up'): Component | null {
  const parent = component.parent();
  if (!parent) return null;

  const siblings = getLayerChildren(parent);
  const index = siblings.indexOf(component);
  if (index < 0) return null;

  const nextIndex = direction === 'up' ? index - 1 : index + 1;
  if (nextIndex < 0 || nextIndex >= siblings.length) return null;

  const snapshot = component.toJSON();
  component.remove();
  const added = parent.components().add(snapshot, { at: nextIndex }) as unknown;
  return Array.isArray(added) ? added[0] as Component | null : added as Component | null;
}

/** Returns true when a layer was hidden from the Canvas layer tree. */
function isLayerHidden(component: Component): boolean {
  return String(component.getAttributes()['data-ap-layer-hidden'] ?? '') === 'true';
}

/** Hides a component while preserving its current display declaration. */
function hideLayerComponent(component: Component): void {
  const styles = component.getStyle() as Record<string, unknown>;
  const display = styleValueToString(styles.display);
  component.addAttributes({
    'data-ap-layer-hidden': 'true',
    ...(display ? { 'data-ap-layer-display': display } : {}),
  });
  component.addStyle({ display: 'none' });
}

/** Restores a component hidden through the Canvas layer tree. */
function showLayerComponent(component: Component): void {
  const previousDisplay = String(component.getAttributes()['data-ap-layer-display'] ?? '').trim();
  if (previousDisplay) {
    component.addStyle({ display: previousDisplay });
  } else {
    component.removeStyle('display');
  }
  component.removeAttributes('data-ap-layer-hidden');
  component.removeAttributes('data-ap-layer-display');
}

/** Generates a readable class hook for quick-style authoring. */
function getSuggestedStyleClassName(component: Component): string {
  const attributes = component.getAttributes();
  const id = normalizeClassName(String(attributes.id ?? ''));
  if (id) return id;

  const tagName = normalizeClassName(String(component.get('tagName') ?? component.get('type') ?? 'component'));
  const base = tagName || 'component';
  const existing = new Set(getComponentClassNames(component));
  if (!existing.has(`canvas-${base}`)) return `canvas-${base}`;

  for (let index = 2; index < 100; index += 1) {
    const candidate = `canvas-${base}-${index}`;
    if (!existing.has(candidate)) return candidate;
  }

  return `canvas-${base}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Limits binding label replacement to components where replacing text is expected. */
function isTextLikeComponent(type: string, tagName: string): boolean {
  return type === 'text' || ['a', 'button', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'label', 'p', 'small', 'span', 'strong'].includes(tagName);
}

/** Escapes user-controlled asset fields before building component HTML. */
function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Escapes binding labels before replacing text-like component content. */
function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
