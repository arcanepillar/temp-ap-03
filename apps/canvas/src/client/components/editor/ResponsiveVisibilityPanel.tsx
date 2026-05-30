/**
 * @module client/components/editor/ResponsiveVisibilityPanel
 * Per-breakpoint visibility controls for the selected GrapesJS component.
 *
 * Uses Canvas-owned `data-ap-hide-*` attributes rather than inline `display`
 * styles so merchants can hide a section on one breakpoint without breaking
 * its normal layout on the others.
 *
 * Styling uses --editor-* CSS variables from globals.css for consistent theming.
 */
import { useEffect, useState } from 'react';
import type { Component } from 'grapesjs';
import { Eye, EyeOff, Monitor, Smartphone, Tablet } from 'lucide-react';
import {
    RESPONSIVE_VISIBILITY_ATTRIBUTES,
    type ResponsiveVisibilityDevice,
} from './responsive-visibility';

interface ResponsiveVisibilityPanelProps {
    component: Component | null;
}

const DEVICES: Array<{
    id: ResponsiveVisibilityDevice;
    label: string;
    icon: typeof Monitor;
}> = [
    { id: 'desktop', label: 'Desktop', icon: Monitor },
    { id: 'tablet', label: 'Tablet', icon: Tablet },
    { id: 'mobile', label: 'Mobile', icon: Smartphone },
];

/** Lets merchants hide the selected component on desktop/tablet/mobile. */
export function ResponsiveVisibilityPanel({ component }: ResponsiveVisibilityPanelProps) {
    const [version, setVersion] = useState(0);

    useEffect(() => {
        if (!component) return;
        const onChange = () => setVersion((current) => current + 1);
        component.on('change:attributes', onChange);
        return () => { component.off('change:attributes', onChange); };
    }, [component]);

    if (!component) return null;

    const attrs = component.getAttributes();

    function toggleDevice(device: ResponsiveVisibilityDevice) {
        if (!component) return;
        const attr = RESPONSIVE_VISIBILITY_ATTRIBUTES[device];
        if (component.getAttributes()[attr] !== undefined) {
            (component as Component & { removeAttributes(name: string): void }).removeAttributes(attr);
        } else {
            component.addAttributes({ [attr]: '' });
        }
        setVersion((current) => current + 1);
    }

    return (
        <div
            className="px-3 py-3"
            style={{ borderBottom: '1px solid var(--editor-border)' }}
            data-version={version}
        >
            <div className="mb-2 flex items-center gap-1.5">
                <Eye size={11} style={{ color: 'var(--editor-text-faint)' }} />
                <p className="text-[9px] font-bold uppercase tracking-widest" style={{ color: 'var(--editor-text-faint)' }}>
                    Visibility
                </p>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
                {DEVICES.map(({ id, label, icon: Icon }) => {
                    const attr = RESPONSIVE_VISIBILITY_ATTRIBUTES[id];
                    const isHidden = attrs[attr] !== undefined;
                    return (
                        <button
                            key={id}
                            type="button"
                            onClick={() => toggleDevice(id)}
                            title={`${isHidden ? 'Show' : 'Hide'} on ${label}`}
                            className="flex flex-col items-center gap-1 rounded py-2 text-[10px] transition"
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
                            <Icon size={14} />
                            <span className="font-medium">{label}</span>
                            <span className="flex items-center gap-0.5 text-[9px]" style={{ opacity: 0.75 }}>
                                {isHidden ? <EyeOff size={9} /> : <Eye size={9} />}
                                {isHidden ? 'Hidden' : 'Visible'}
                            </span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
