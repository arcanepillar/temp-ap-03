/**
 * @module client/components/editor/PseudoStatePanel
 * Button group for selecting which CSS pseudo-state to edit in the style manager.
 *
 * GrapesJS's CSS Composer supports writing styles for :hover, :focus, :active,
 * and :visited via editor.StyleManager.select(target, { state }).
 * This panel surfaces that capability as a compact button group above the style
 * manager so merchants can style interactive states without knowing CSS selectors.
 *
 * When "Normal" is active, styles are written to the base selector.
 * When ":hover" etc. is active, GrapesJS writes `selector:hover { ... }`.
 */
import { useEffect, useState } from 'react';
import type { Editor as GrapesEditor, Component } from 'grapesjs';

const STATES: { label: string; value: string }[] = [
    { label: 'Normal', value: '' },
    { label: 'Hover', value: ':hover' },
    { label: 'Focus', value: ':focus' },
    { label: 'Active', value: ':active' },
];

interface PseudoStatePanelProps {
    editor: GrapesEditor | null;
    component: Component | null;
    /** Called when the active state changes — lets StylePanel read the correct CSS rule. */
    onStateChange?: (state: string) => void;
}

export function PseudoStatePanel({ editor, component, onStateChange }: PseudoStatePanelProps) {
    const [activeState, setActiveState] = useState('');

    // Reset to Normal whenever the selected component changes.
    useEffect(() => {
        setActiveState('');
        onStateChange?.('');
    }, [component]); // onStateChange is intentionally omitted — it's a stable callback

    // Apply the state selection to GrapesJS style manager.
    useEffect(() => {
        if (!editor || !component) return;
        try {
            // GrapesJS writes hover/focus styles by setting the selector state.
            // We locate the component's canonical ap-c-* selector and tell the
            // style manager to target it in the chosen pseudo-state.
            const classes = component.getClasses() as string[];
            const apClass = classes.find((c) => c.startsWith('ap-c-'));
            if (!apClass) return;
            const selector = activeState ? `.${apClass}${activeState}` : `.${apClass}`;
            // GrapesJS accepts a CSS selector string as the first argument.
            (editor.StyleManager.select as (target: string) => void)(selector);
        } catch {
            // StyleManager.select may throw if the component is not stylable.
        }
    }, [editor, component, activeState]);

    // Only show when a component is selected.
    if (!component) return null;

    return (
        <div
            className="flex items-center gap-1.5 px-3 py-2"
            style={{ borderBottom: '1px solid var(--editor-border)' }}
        >
            <span className="text-[9px] font-bold uppercase tracking-widest shrink-0" style={{ color: 'var(--editor-text-faint)' }}>
                State
            </span>
            <div
                className="flex flex-1 overflow-hidden rounded-md"
                style={{ border: '1px solid var(--editor-border)' }}
            >
                {STATES.map(({ label, value }) => {
                    const isActive = activeState === value;
                    return (
                        <button
                            key={value}
                            type="button"
                            onClick={() => {
                                setActiveState(value);
                                onStateChange?.(value);
                            }}
                            className="flex-1 py-1 text-[10px] font-medium transition"
                            style={
                                isActive
                                    ? {
                                          background: 'var(--editor-accent)',
                                          color: '#fff',
                                      }
                                    : {
                                          background: 'var(--editor-surface-raised)',
                                          color: 'var(--editor-text-muted)',
                                          borderLeft: value !== '' ? '1px solid var(--editor-border)' : undefined,
                                      }
                            }
                            title={value ? `Edit ${value} styles` : 'Edit base styles'}
                        >
                            {label}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
