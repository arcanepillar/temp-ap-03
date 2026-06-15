/**
 * @module client/components/editor/RightSidebar
 * Right sidebar for the Canvas editor: selected-component styling and properties.
 *
 * The Styles tab mounts the native GrapesJS style manager into `#canvas-style-panel`.
 * This gives merchants the full native experience — class selector input, pseudo-state
 * picker, all CSS properties with the new color picker — exactly as in the GrapesJS demo.
 *
 * The Properties tab keeps our custom React panels (traits, responsive visibility,
 * animations) which provide richer UX than native GrapesJS traits for our typed blocks.
 *
 * Styling uses --editor-* CSS variables from globals.css for consistent theming.
 */
import { useEffect, useState } from 'react';
import type React from 'react';
import type { Editor as GrapesEditor, Component } from 'grapesjs';
import { Brush, Copy, Globe, ImageIcon, MousePointer2, Settings2, Trash2 } from 'lucide-react';
import { TraitPanel } from './TraitPanel';
import { ResponsiveVisibilityPanel } from './ResponsiveVisibilityPanel';
import { AnimationPanel } from './AnimationPanel';
import type { CanvasDesignTokens } from '@/lib/design-tokens';

/**
 * Component types that have meaningful trait content — switch to Properties tab
 * automatically when one of these is selected so merchants see edit controls immediately.
 */
const CONTENT_COMPONENT_TYPES = new Set([
    'ap-image', 'ap-video', 'ap-map', 'ap-gallery', 'ap-form-embed',
    'ap-product-card', 'ap-product-grid', 'ap-category-tiles', 'ap-brand-strip',
]);

interface RightSidebarProps {
    editor: GrapesEditor | null;
    selectedComponent: Component | null;
    // designTokens kept in interface for future use (brand color swatches in native picker)
    designTokens?: CanvasDesignTokens | null;
}

export function RightSidebar({
    editor,
    selectedComponent,
}: RightSidebarProps) {
    const [activeTab, setActiveTab] = useState<'styles' | 'properties'>('styles');

    // Auto-switch to Properties tab when a content component is selected.
    useEffect(() => {
        if (!selectedComponent) return;
        const type = selectedComponent.get('type') as string | undefined;
        if (type && CONTENT_COMPONENT_TYPES.has(type)) {
            setActiveTab('properties');
        } else {
            setActiveTab('styles');
        }
    }, [selectedComponent]);

    const hasSelection = selectedComponent !== null;
    const selectedLabel = hasSelection
        ? ((selectedComponent.get('name') as string | undefined) ??
           (selectedComponent.get('type') as string | undefined) ??
           'Component')
        : null;

    const isImage = selectedComponent?.get('type') === 'ap-image';

    function handleReplaceImage() {
        if (!editor || !selectedComponent) return;
        editor.runCommand('open-assets', {
            select: (url: string) => {
                const img = selectedComponent.find('img')[0];
                if (img) img.addAttributes({ src: url });
            },
        });
    }

    function handleDuplicate() {
        if (editor) editor.runCommand('tlb-clone');
    }

    function handleDelete() {
        if (editor) editor.runCommand('core:component-delete');
    }

    /**
     * Converts the selected component into a GrapesJS Symbol (global section).
     * Once a symbol, editing it on any page propagates to all instances.
     * The command is provided by @silexlabs/grapesjs-symbols.
     */
    function handleSaveAsGlobalSection() {
        if (!editor || !selectedComponent) return;
        editor.runCommand('gjs-symbol-create', { component: selectedComponent });
    }

    return (
        <div
            className="flex h-full flex-col overflow-hidden"
            style={{ background: 'var(--editor-surface)' }}
        >
            {/* Tab bar */}
            <div
                className="flex h-9 shrink-0"
                style={{ borderBottom: '1px solid var(--editor-border)', background: 'var(--editor-surface-raised)' }}
            >
                <TabButton active={activeTab === 'styles'} onClick={() => setActiveTab('styles')}>
                    <Brush size={12} />
                    Styles
                </TabButton>
                <TabButton active={activeTab === 'properties'} onClick={() => setActiveTab('properties')}>
                    <Settings2 size={12} />
                    Properties
                </TabButton>
            </div>

            {/* Selection badge */}
            <div
                className="flex items-center justify-between px-3 py-1.5"
                style={{ borderBottom: '1px solid var(--editor-border)' }}
            >
                <p className="text-[9px] font-bold uppercase tracking-widest" style={{ color: 'var(--editor-text-faint)' }}>
                    Selection
                </p>
                {selectedLabel && (
                    <span
                        className="max-w-32 truncate rounded px-1.5 py-0.5 text-[9px]"
                        style={{
                            background: 'var(--editor-surface-raised)',
                            color: 'var(--editor-text-muted)',
                            border: '1px solid var(--editor-border)',
                        }}
                        title={selectedLabel}
                    >
                        {selectedLabel}
                    </span>
                )}
            </div>

            <div className="relative min-h-0 flex-1 overflow-y-auto">
                {/* Contextual action bar */}
                {hasSelection && (
                    <div
                        className="flex flex-wrap items-center gap-1 px-2 py-1.5"
                        style={{ borderBottom: '1px solid var(--editor-border)' }}
                    >
                        {isImage && (
                            <SidebarAction onClick={handleReplaceImage} title="Replace image">
                                <ImageIcon size={11} />
                                <span>Replace</span>
                            </SidebarAction>
                        )}
                        <SidebarAction onClick={handleDuplicate} title="Duplicate (Ctrl+D)">
                            <Copy size={11} />
                            <span>Duplicate</span>
                        </SidebarAction>
                        <SidebarAction onClick={handleSaveAsGlobalSection} title="Save as a reusable global section — edit once, update everywhere">
                            <Globe size={11} />
                            <span>Global</span>
                        </SidebarAction>
                        <SidebarAction onClick={handleDelete} title="Delete (Del)" danger>
                            <Trash2 size={11} />
                            <span>Delete</span>
                        </SidebarAction>
                    </div>
                )}

                {/*
                 * Native GrapesJS style manager mounts here.
                 * Visibility is toggled via className rather than display:none so GrapesJS
                 * can still measure the panel and render properties correctly when hidden.
                 * The style manager is always in the DOM — GrapesJS requires a stable mount point.
                 */}
                <div
                    id="canvas-style-panel"
                    className={activeTab === 'styles' ? 'block' : 'hidden'}
                />

                <div className={activeTab === 'properties' ? 'block' : 'hidden'}>
                    {/* React-rendered trait panel — shows content controls for typed blocks. */}
                    <TraitPanel editor={editor} component={selectedComponent} />

                    {/* Per-breakpoint visibility compiles to static CSS in both preview and published page. */}
                    <ResponsiveVisibilityPanel component={selectedComponent} />

                    {/* CSS animation presets — on-load or scroll-triggered via runtime IntersectionObserver. */}
                    <AnimationPanel component={selectedComponent} />
                </div>

                {/* Empty selection hint */}
                {!hasSelection && (
                    <div className="flex flex-col items-center justify-center gap-2 px-4 py-8 text-center">
                        <div
                            className="flex h-10 w-10 items-center justify-center rounded-full"
                            style={{ background: 'var(--editor-surface-raised)' }}
                        >
                            <MousePointer2 size={18} style={{ color: 'var(--editor-text-faint)' }} />
                        </div>
                        <p className="text-xs" style={{ color: 'var(--editor-text-muted)' }}>
                            Click any element on the canvas to inspect and style it
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}

/** Compact tab button for the right sidebar header. */
function TabButton({
    active,
    children,
    onClick,
}: {
    active: boolean;
    children: React.ReactNode;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="flex flex-1 items-center justify-center gap-1.5 border-b px-2 text-xs font-medium transition"
            style={
                active
                    ? {
                          borderBottomColor: 'var(--editor-accent)',
                          color: 'var(--editor-accent)',
                          background: 'var(--editor-surface)',
                      }
                    : {
                          borderBottomColor: 'transparent',
                          color: 'var(--editor-text-muted)',
                      }
            }
        >
            {children}
        </button>
    );
}

/** Compact action button shown in the selection action bar. */
function SidebarAction({
    children,
    onClick,
    title,
    danger,
}: {
    children: React.ReactNode;
    onClick: () => void;
    title: string;
    danger?: boolean;
}) {
    return (
        <button
            onClick={onClick}
            title={title}
            className="flex items-center gap-1 rounded px-2 py-1 text-[10px] transition"
            style={{ color: danger ? 'var(--editor-text-muted)' : 'var(--editor-text-secondary)' }}
            onMouseEnter={(e) => {
                (e.currentTarget as HTMLButtonElement).style.background = danger
                    ? 'rgb(239 68 68 / 0.08)'
                    : 'var(--editor-surface-raised)';
                (e.currentTarget as HTMLButtonElement).style.color = danger
                    ? '#ef4444'
                    : 'var(--editor-text)';
            }}
            onMouseLeave={(e) => {
                (e.currentTarget as HTMLButtonElement).style.background = '';
                (e.currentTarget as HTMLButtonElement).style.color = danger
                    ? 'var(--editor-text-muted)'
                    : 'var(--editor-text-secondary)';
            }}
        >
            {children}
        </button>
    );
}
