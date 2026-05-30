/**
 * @module client/components/editor/NavigatorTools
 * Focused controls for the selected layer in GrapesJS's built-in navigator.
 *
 * Canvas keeps the native Layer Manager for drag/drop ordering, but adds a
 * React control strip for operations merchants expect from page builders:
 * rename, lock/unlock, hide/show, select parent, and a quick device-visibility
 * toggle so merchants can hide a block on mobile without leaving the layers panel.
 *
 * Styling uses --editor-* CSS variables from globals.css for consistent theming.
 */
import { useEffect, useRef, useState } from 'react';
import type { Component, Editor as GrapesEditor } from 'grapesjs';
import {
    ArrowUpToLine, Check, Eye, EyeOff, Lock,
    Monitor, Pencil, Smartphone, Tablet, Unlock, X,
} from 'lucide-react';
import {
    RESPONSIVE_VISIBILITY_ATTRIBUTES,
    type ResponsiveVisibilityDevice,
} from './responsive-visibility';

interface NavigatorToolsProps {
    editor: GrapesEditor | null;
    component: Component | null;
}

interface LayerState {
    locked: boolean;
    name: string;
    visible: boolean;
}

/** Returns a readable fallback label for components without custom layer names. */
function fallbackLayerName(component: Component): string {
    const explicitName = component.get('name') as string | undefined;
    if (explicitName) return explicitName;

    const type = String(component.get('type') ?? '');
    if (type && type !== 'default') {
        return type
            .replace(/^ap-/, '')
            .replace(/-/g, ' ')
            .replace(/\b\w/g, (char) => char.toUpperCase());
    }

    const tagName = String(component.get('tagName') ?? 'Element');
    return tagName.toUpperCase();
}

const DEVICE_VISIBILITY: Array<{
    id: ResponsiveVisibilityDevice;
    label: string;
    Icon: typeof Monitor;
}> = [
    { id: 'desktop', label: 'Desktop', Icon: Monitor },
    { id: 'tablet', label: 'Tablet', Icon: Tablet },
    { id: 'mobile', label: 'Mobile', Icon: Smartphone },
];

/** Selected-layer controls shown above the built-in GrapesJS layer tree. */
export function NavigatorTools({ editor, component }: NavigatorToolsProps) {
    const [layerState, setLayerState] = useState<LayerState | null>(null);
    const [isRenaming, setIsRenaming] = useState(false);
    const [renameValue, setRenameValue] = useState('');
    const renameInputRef = useRef<HTMLInputElement>(null);
    const [visVersion, setVisVersion] = useState(0);

    useEffect(() => {
        if (!editor || !component) {
            setLayerState(null);
            setIsRenaming(false);
            return;
        }
        const selectedEditor = editor;
        const selectedComponent = component;

        function sync() {
            setLayerState({
                locked: selectedEditor.Layers.isLocked(selectedComponent),
                name: selectedEditor.Layers.getName(selectedComponent) || fallbackLayerName(selectedComponent),
                visible: selectedEditor.Layers.isVisible(selectedComponent),
            });
        }

        selectedEditor.on('layer:component component:update component:selected', sync);
        sync();

        return () => {
            selectedEditor.off('layer:component component:update component:selected', sync);
        };
    }, [editor, component]);

    // Track attribute changes for device visibility toggles.
    useEffect(() => {
        if (!component) return;
        const onChange = () => setVisVersion((v) => v + 1);
        component.on('change:attributes', onChange);
        return () => { component.off('change:attributes', onChange); };
    }, [component]);

    // Focus the rename input when it appears.
    useEffect(() => {
        if (isRenaming) renameInputRef.current?.select();
    }, [isRenaming]);

    if (!editor || !component || !layerState) {
        return (
            <div
                className="px-3 py-3 text-xs"
                style={{ color: 'var(--editor-text-faint)', borderBottom: '1px solid var(--editor-border)' }}
            >
                Select a layer to rename, lock, or toggle visibility.
            </div>
        );
    }

    function commitRename() {
        const trimmed = renameValue.trim();
        if (trimmed) {
            editor!.Layers.setName(component!, trimmed);
            setLayerState((s) => s ? { ...s, name: trimmed } : s);
        }
        setIsRenaming(false);
    }

    function toggleLock() {
        editor!.Layers.setLocked(component!, !layerState!.locked);
        setLayerState((s) => s ? { ...s, locked: !s.locked } : s);
    }

    function toggleVisibility() {
        editor!.Layers.setVisible(component!, !layerState!.visible);
        setLayerState((s) => s ? { ...s, visible: !s.visible } : s);
    }

    function selectParent() {
        const parent = component!.parent();
        if (parent) editor!.select(parent);
    }

    function toggleDeviceVisibility(device: ResponsiveVisibilityDevice) {
        const attr = RESPONSIVE_VISIBILITY_ATTRIBUTES[device];
        if (component!.getAttributes()[attr] !== undefined) {
            (component as Component & { removeAttributes(name: string): void }).removeAttributes(attr);
        } else {
            component!.addAttributes({ [attr]: '' });
        }
        setVisVersion((v) => v + 1);
    }

    const attrs = component.getAttributes();

    return (
        <div
            className="px-3 py-2.5"
            style={{ borderBottom: '1px solid var(--editor-border)' }}
            data-vis-version={visVersion}
        >
            {/* Layer name — click pencil to rename inline */}
            <div className="mb-2.5">
                <div className="mb-1 flex items-center justify-between">
                    <label className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-widest" style={{ color: 'var(--editor-text-faint)' }}>
                        <Pencil size={9} />
                        Layer
                    </label>
                    {!isRenaming && (
                        <button
                            type="button"
                            onClick={() => { setRenameValue(layerState.name); setIsRenaming(true); }}
                            className="rounded px-1.5 py-0.5 text-[9px] transition"
                            style={{ color: 'var(--editor-text-faint)' }}
                            title="Rename layer"
                        >
                            Rename
                        </button>
                    )}
                </div>

                {isRenaming ? (
                    <div className="flex gap-1">
                        <input
                            ref={renameInputRef}
                            type="text"
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') commitRename();
                                if (e.key === 'Escape') setIsRenaming(false);
                            }}
                            maxLength={60}
                            className="flex-1 rounded px-2 py-1 text-xs outline-none transition"
                            style={{
                                background: 'var(--editor-surface-raised)',
                                border: '1px solid var(--editor-accent)',
                                color: 'var(--editor-text)',
                                boxShadow: '0 0 0 1px var(--editor-accent-subtle)',
                            }}
                        />
                        <button
                            type="button"
                            onClick={commitRename}
                            className="rounded px-2 text-white"
                            style={{ background: 'var(--editor-accent)' }}
                            title="Save name"
                        >
                            <Check size={12} />
                        </button>
                        <button
                            type="button"
                            onClick={() => setIsRenaming(false)}
                            className="rounded px-1.5 transition"
                            style={{ color: 'var(--editor-text-muted)', border: '1px solid var(--editor-border)' }}
                            title="Cancel"
                        >
                            <X size={12} />
                        </button>
                    </div>
                ) : (
                    <div
                        className="truncate rounded px-2 py-1.5 text-xs font-medium"
                        style={{
                            background: 'var(--editor-surface-raised)',
                            border: '1px solid var(--editor-border)',
                            color: 'var(--editor-text)',
                        }}
                        title={layerState.name}
                    >
                        {layerState.name}
                    </div>
                )}
            </div>

            {/* Layer actions — lock, visibility, parent */}
            <div className="mb-3 grid grid-cols-3 gap-1">
                <NavButton
                    onClick={toggleLock}
                    title={layerState.locked ? 'Unlock layer' : 'Lock layer'}
                    active={layerState.locked}
                    activeColor="amber"
                >
                    {layerState.locked ? <Unlock size={11} /> : <Lock size={11} />}
                    {layerState.locked ? 'Unlock' : 'Lock'}
                </NavButton>
                <NavButton
                    onClick={toggleVisibility}
                    title={layerState.visible ? 'Hide layer' : 'Show layer'}
                    active={!layerState.visible}
                    activeColor="amber"
                >
                    {layerState.visible ? <EyeOff size={11} /> : <Eye size={11} />}
                    {layerState.visible ? 'Hide' : 'Show'}
                </NavButton>
                <NavButton
                    onClick={selectParent}
                    disabled={!component.parent()}
                    title="Select parent layer"
                >
                    <ArrowUpToLine size={11} />
                    Parent
                </NavButton>
            </div>

            {/* Device visibility — hide on specific breakpoints */}
            <div>
                <p className="mb-1.5 text-[9px] font-bold uppercase tracking-widest" style={{ color: 'var(--editor-text-faint)' }}>
                    Hide on device
                </p>
                <div className="grid grid-cols-3 gap-1">
                    {DEVICE_VISIBILITY.map(({ id, label, Icon }) => {
                        const attr = RESPONSIVE_VISIBILITY_ATTRIBUTES[id];
                        const isHidden = attrs[attr] !== undefined;
                        return (
                            <button
                                key={id}
                                type="button"
                                onClick={() => toggleDeviceVisibility(id)}
                                title={`${isHidden ? 'Show' : 'Hide'} on ${label}`}
                                className="flex flex-col items-center gap-1 rounded py-1.5 text-[9px] transition"
                                style={isHidden ? {
                                    border: '1px solid rgb(245 158 11 / 0.4)',
                                    background: 'rgb(245 158 11 / 0.08)',
                                    color: '#d97706',
                                } : {
                                    border: '1px solid var(--editor-border)',
                                    background: 'var(--editor-surface-raised)',
                                    color: 'var(--editor-text-muted)',
                                }}
                            >
                                <Icon size={13} />
                                <span>{label}</span>
                                <span className="flex items-center gap-0.5" style={{ opacity: 0.75 }}>
                                    {isHidden ? <EyeOff size={8} /> : <Eye size={8} />}
                                    {isHidden ? 'Hidden' : 'Shown'}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}

function NavButton({
    children,
    onClick,
    title,
    disabled,
    active,
    activeColor = 'indigo',
}: {
    children: React.ReactNode;
    onClick: () => void;
    title: string;
    disabled?: boolean;
    active?: boolean;
    activeColor?: 'indigo' | 'amber';
}) {
    const activeStyle = activeColor === 'amber'
        ? { border: '1px solid rgb(245 158 11 / 0.4)', background: 'rgb(245 158 11 / 0.08)', color: '#d97706' }
        : { border: '1px solid var(--editor-accent)', background: 'var(--editor-accent-subtle)', color: 'var(--editor-accent)' };

    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            title={title}
            className="flex items-center justify-center gap-1 rounded py-1 text-[10px] transition disabled:cursor-not-allowed disabled:opacity-40"
            style={active ? activeStyle : {
                border: '1px solid var(--editor-border)',
                background: 'var(--editor-surface-raised)',
                color: 'var(--editor-text-muted)',
            }}
        >
            {children}
        </button>
    );
}
