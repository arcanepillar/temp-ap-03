/**
 * @module client/components/editor/EditorRail
 * Studio-style icon rail for primary editor panels.
 *
 * Keeps the working canvas close to the center while still giving merchants
 * one-click access to blocks and media. The larger block drawer can collapse,
 * unlike the old always-visible left sidebar.
 *
 * Styling uses --editor-* CSS variables from globals.css for consistent theming.
 */
import type React from 'react';
import { Bookmark, Box, FileText, Globe, History, ImageIcon, Keyboard, Layers3, PanelLeftClose, PanelLeftOpen } from 'lucide-react';

type RailPanel = 'blocks' | 'my-blocks' | 'layers' | 'history' | 'media' | 'shortcuts' | 'page-options' | 'symbols';

interface EditorRailProps {
    activePanel: RailPanel | null;
    onPanelChange: (panel: RailPanel | null) => void;
}

const RAIL_ITEMS: Array<{
    id: RailPanel;
    label: string;
    icon: React.ReactNode;
}> = [
    { id: 'blocks', label: 'Blocks', icon: <Box size={16} /> },
    { id: 'my-blocks', label: 'My Blocks', icon: <Bookmark size={16} /> },
    { id: 'layers', label: 'Layers', icon: <Layers3 size={16} /> },
    { id: 'symbols', label: 'Global Sections', icon: <Globe size={16} /> },
    { id: 'history', label: 'History', icon: <History size={16} /> },
    { id: 'media', label: 'Media Library', icon: <ImageIcon size={16} /> },
    { id: 'page-options', label: 'Page Settings', icon: <FileText size={16} /> },
    { id: 'shortcuts', label: 'Keyboard Shortcuts', icon: <Keyboard size={16} /> },
];

/** Narrow left-side rail matching the density of modern page builders. */
export function EditorRail({ activePanel, onPanelChange }: EditorRailProps) {
    return (
        <aside
            className="flex w-10 shrink-0 flex-col items-center py-1"
            style={{
                background: 'var(--editor-rail)',
                borderRight: '1px solid var(--editor-border)',
            }}
        >
            {/* Collapse / expand toggle */}
            <button
                type="button"
                onClick={() => onPanelChange(activePanel === 'blocks' ? null : 'blocks')}
                title={activePanel === 'blocks' ? 'Collapse sidebar' : 'Expand blocks'}
                className="mb-2 mt-1 flex h-7 w-7 items-center justify-center rounded transition"
                style={{ color: 'var(--editor-text-muted)' }}
                onMouseEnter={(e) => {
                    (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-surface-hover)';
                    (e.currentTarget as HTMLButtonElement).style.color = 'var(--editor-text)';
                }}
                onMouseLeave={(e) => {
                    (e.currentTarget as HTMLButtonElement).style.background = '';
                    (e.currentTarget as HTMLButtonElement).style.color = 'var(--editor-text-muted)';
                }}
            >
                {activePanel === 'blocks' ? <PanelLeftClose size={15} /> : <PanelLeftOpen size={15} />}
            </button>

            <div className="flex flex-col items-center gap-1">
                {RAIL_ITEMS.map((item) => {
                    const isActive = activePanel === item.id;
                    return (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => onPanelChange(isActive ? null : item.id)}
                            title={item.label}
                            className="flex h-8 w-8 items-center justify-center rounded transition"
                            style={
                                isActive
                                    ? { background: 'var(--editor-accent)', color: '#fff' }
                                    : { color: 'var(--editor-text-muted)' }
                            }
                            onMouseEnter={(e) => {
                                if (!isActive) {
                                    (e.currentTarget as HTMLButtonElement).style.background = 'var(--editor-surface-hover)';
                                    (e.currentTarget as HTMLButtonElement).style.color = 'var(--editor-text)';
                                }
                            }}
                            onMouseLeave={(e) => {
                                if (!isActive) {
                                    (e.currentTarget as HTMLButtonElement).style.background = '';
                                    (e.currentTarget as HTMLButtonElement).style.color = 'var(--editor-text-muted)';
                                }
                            }}
                        >
                            {item.icon}
                        </button>
                    );
                })}
            </div>
        </aside>
    );
}

export type { RailPanel };
