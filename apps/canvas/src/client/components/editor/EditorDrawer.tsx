/**
 * @module client/components/editor/EditorDrawer
 * Collapsible left drawer for primary editor panels.
 *
 * Blocks, My Blocks, Layers, History, and Media live here so the right sidebar
 * can stay focused on selected-component styling and properties. The layer
 * manager mount remains in the DOM at all times because GrapesJS appends its
 * native tree once during editor initialization.
 *
 * Styling uses --editor-* CSS variables from globals.css for consistent theming.
 */
import type React from 'react';
import type { Component, Editor as GrapesEditor } from 'grapesjs';
import { Globe, History, Layers } from 'lucide-react';
import { BlockPanel } from './BlockPanel';
import { SavedBlocksPanel } from './SavedBlocksPanel';
import { MediaLibrary } from './MediaLibrary';
import { NavigatorTools } from './NavigatorTools';
import { PageOptionsPanel } from './PageOptionsPanel';
import { RevisionPanel } from './RevisionPanel';
import type { RailPanel } from './EditorRail';

interface EditorDrawerProps {
    activePanel: RailPanel | null;
    editor: GrapesEditor | null;
    selectedComponent: Component | null;
    pageId: number;
    channelId: number;
    tier: string;
    customBlockVersion: number;
    revisionRefreshKey: number;
    onRevisionRestore: (projectJsonUrl: string, revision: number) => void;
    onRevisionSectionInsert: (componentJson: unknown, revision: number, projectData: unknown) => void;
    /** Called when the merchant selects a media item from the inline media panel. */
    onMediaSelect?: (url: string) => void;
    /** Current page name — passed into PageOptionsPanel for initialisation. */
    pageName: string;
    /** Called by PageOptionsPanel when the merchant saves a new page name. */
    onPageNameChange: (name: string) => void;
}

/** Shows the active left-side module while preserving GrapesJS mount points. */
export function EditorDrawer({
    activePanel,
    editor,
    selectedComponent,
    pageId,
    channelId,
    tier,
    customBlockVersion,
    revisionRefreshKey,
    onRevisionRestore,
    onRevisionSectionInsert,
    onMediaSelect,
    pageName,
    onPageNameChange,
}: EditorDrawerProps) {
    // These mounts must always be in the DOM. GrapesJS attaches its native UI (BlocksView,
    // LayerManager, Symbols) to these nodes during editor init and cannot re-attach later.
    // The block panel mount is kept hidden — GrapesJS needs it to set up config.getSorter
    // so that editor.Blocks.startDrag() works from our custom React BlockPanel.
    const blockPanelMount = <div id="canvas-block-panel" className="hidden" />;
    const layerPanelMount = <div id="canvas-layer-panel" />;
    const symbolsPanelMount = <div id="canvas-symbols-panel" />;

    if (!activePanel || activePanel === 'shortcuts') {
        return (
            <div className="hidden">
                {blockPanelMount}
                {layerPanelMount}
                {symbolsPanelMount}
            </div>
        );
    }

    return (
        <aside
            className="w-64 shrink-0 overflow-hidden"
            style={{
                borderRight: '1px solid var(--editor-border)',
                background: 'var(--editor-surface)',
            }}
        >
            {/* Always keep the block panel mount in the DOM — GrapesJS BlocksView must
                stay attached so config.getSorter remains available for startDrag. */}
            {blockPanelMount}

            <div className={activePanel === 'blocks' ? 'h-full' : 'hidden'}>
                <BlockPanel editor={editor} tier={tier} customBlockVersion={customBlockVersion} />
            </div>

            <div className={activePanel === 'my-blocks' ? 'h-full' : 'hidden'}>
                <SavedBlocksPanel editor={editor} customBlockVersion={customBlockVersion} />
            </div>

            <div className={activePanel === 'layers' ? 'flex h-full flex-col' : 'hidden'}>
                <PanelHeader icon={<Layers size={12} />} title="Layers" />
                <NavigatorTools editor={editor} component={selectedComponent} />
                <div className="min-h-0 flex-1 overflow-y-auto">
                    {layerPanelMount}
                </div>
            </div>

            {/* Global Sections (symbols) — GrapesJS symbols plugin mounts its UI here */}
            <div className={activePanel === 'symbols' ? 'flex h-full flex-col' : 'hidden'}>
                <PanelHeader icon={<Globe size={12} />} title="Global Sections" />
                <div className="min-h-0 flex-1 overflow-y-auto">
                    {symbolsPanelMount}
                </div>
            </div>

            <div className={activePanel === 'history' ? 'h-full overflow-y-auto' : 'hidden'}>
                <PanelHeader icon={<History size={12} />} title="History" />
                <RevisionPanel
                    pageId={pageId}
                    channelId={channelId}
                    hasRevisionHistory={tier !== 'free'}
                    refreshKey={revisionRefreshKey}
                    onRestore={onRevisionRestore}
                    onInsertSection={onRevisionSectionInsert}
                />
            </div>

            {/* Inline media library — shown when rail media icon is clicked without a pending image callback */}
            {activePanel === 'media' && (
                <div className="h-full overflow-hidden">
                    <MediaLibrary
                        canUpload={tier !== 'free'}
                        inline
                        onSelect={(url) => { onMediaSelect?.(url); }}
                        onClose={() => {}}
                    />
                </div>
            )}

            {/* Page settings panel — title, visibility, type, SEO meta */}
            {activePanel === 'page-options' && (
                <div className="h-full overflow-hidden">
                    <PageOptionsPanel
                        pageId={pageId}
                        channelId={channelId}
                        initialName={pageName}
                        initialUrl=""
                        onNameChange={onPageNameChange}
                    />
                </div>
            )}
        </aside>
    );
}

/** Small drawer heading used by non-block modules. */
function PanelHeader({ icon, title }: { icon: React.ReactNode; title: string }) {
    return (
        <div
            className="flex items-center gap-1.5 px-3 py-2.5"
            style={{
                borderBottom: '1px solid var(--editor-border)',
                background: 'var(--editor-surface-raised)',
            }}
        >
            <span style={{ color: 'var(--editor-text-muted)' }}>{icon}</span>
            <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--editor-text-muted)' }}>
                {title}
            </p>
        </div>
    );
}
