/**
 * @module client/components/editor/AnimationPanel
 * Per-element animation controls for the selected GrapesJS component.
 *
 * Stores animation settings as `data-ap-animation*` attributes on the component.
 * Duration, delay, and easing are also written as CSS custom properties
 * (--ap-anim-duration etc.) directly on the component's inline style so the
 * editor preview reflects them immediately without waiting for a CSS recompile.
 *
 * Scroll-triggered animations display a note because the IntersectionObserver
 * in ap-editor-v1.js is not active inside the editor iframe.
 *
 * Styling uses --editor-* CSS variables for consistent light/dark theming.
 */
import React, { useEffect, useState } from 'react';
import type { Component } from 'grapesjs';
import { Sparkles } from 'lucide-react';
import { ANIMATION_PRESETS, ANIMATION_EASINGS } from './animations';

interface AnimationPanelProps {
    component: Component | null;
}

/** Reads a data-ap-animation* attribute from the component, returning '' if absent. */
function getAttr(component: Component, name: string): string {
    const val = component.getAttributes()[name];
    return val !== undefined ? String(val) : '';
}

/**
 * Writes a CSS custom property onto the component's inline style.
 * GrapesJS stores inline styles separately from CSS rules — this keeps the
 * preview in sync without writing a class rule for per-element timing values.
 */
function setStyleProp(component: Component, prop: string, value: string) {
    const current = (component.get('style') as Record<string, string>) ?? {};
    if (value) {
        component.set('style', { ...current, [prop]: value });
    } else {
        const next = { ...current };
        delete next[prop];
        component.set('style', next);
    }
}

/** Animation panel — controls preset, trigger, duration, delay, and easing. */
export function AnimationPanel({ component }: AnimationPanelProps) {
    const [version, setVersion] = useState(0);

    useEffect(() => {
        if (!component) return;
        const onChange = () => setVersion((v) => v + 1);
        component.on('change:attributes change:style', onChange);
        return () => { component.off('change:attributes change:style', onChange); };
    }, [component]);

    if (!component) return null;

    const preset   = getAttr(component, 'data-ap-animation');
    const trigger  = getAttr(component, 'data-ap-animation-trigger');
    const duration = getAttr(component, 'data-ap-animation-duration') || '0.6s';
    const delay    = getAttr(component, 'data-ap-animation-delay') || '0s';
    const easing   = getAttr(component, 'data-ap-animation-easing') || 'ease-out';

    function setPreset(value: string) {
        if (!component) return;
        if (value) {
            component.addAttributes({ 'data-ap-animation': value });
        } else {
            // Remove all animation attributes when preset is cleared.
            const rm = component as Component & { removeAttributes(name: string): void };
            rm.removeAttributes('data-ap-animation');
            rm.removeAttributes('data-ap-animation-trigger');
            rm.removeAttributes('data-ap-animation-duration');
            rm.removeAttributes('data-ap-animation-delay');
            rm.removeAttributes('data-ap-animation-easing');
            setStyleProp(component, '--ap-anim-duration', '');
            setStyleProp(component, '--ap-anim-delay', '');
            setStyleProp(component, '--ap-anim-easing', '');
        }
        setVersion((v) => v + 1);
    }

    function setTrigger(value: string) {
        if (!component) return;
        if (value) {
            component.addAttributes({ 'data-ap-animation-trigger': value });
        } else {
            (component as Component & { removeAttributes(name: string): void }).removeAttributes('data-ap-animation-trigger');
        }
        setVersion((v) => v + 1);
    }

    function setDuration(value: string) {
        if (!component) return;
        const v = value.trim() || '0.6s';
        component.addAttributes({ 'data-ap-animation-duration': v });
        setStyleProp(component, '--ap-anim-duration', v);
        setVersion((c) => c + 1);
    }

    function setDelay(value: string) {
        if (!component) return;
        const v = value.trim() || '0s';
        component.addAttributes({ 'data-ap-animation-delay': v });
        setStyleProp(component, '--ap-anim-delay', v);
        setVersion((c) => c + 1);
    }

    function setEasing(value: string) {
        if (!component) return;
        component.addAttributes({ 'data-ap-animation-easing': value });
        setStyleProp(component, '--ap-anim-easing', value);
        setVersion((c) => c + 1);
    }

    const hasAnimation = Boolean(preset);

    return (
        <div
            className="px-3 py-3"
            style={{ borderBottom: '1px solid var(--editor-border)' }}
            data-version={version}
        >
            <div className="mb-2 flex items-center gap-1.5">
                <Sparkles size={11} style={{ color: 'var(--editor-text-faint)' }} />
                <p className="text-[9px] font-bold uppercase tracking-widest" style={{ color: 'var(--editor-text-faint)' }}>
                    Animation
                </p>
            </div>

            {/* Preset select */}
            <div className="space-y-2">
                <select
                    value={preset}
                    onChange={(e) => setPreset(e.target.value)}
                    className="w-full rounded-md px-2 py-1.5 text-xs outline-none transition"
                    style={{
                        background: 'var(--editor-surface-raised)',
                        border: '1px solid var(--editor-border)',
                        color: 'var(--editor-text)',
                    }}
                >
                    <option value="">None</option>
                    {ANIMATION_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>{p.label}</option>
                    ))}
                </select>

                {hasAnimation && (
                    <>
                        {/* Trigger */}
                        <div className="grid grid-cols-2 gap-1">
                            {[
                                { id: '', label: 'On Load' },
                                { id: 'scroll', label: 'On Scroll' },
                            ].map((opt) => (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => setTrigger(opt.id)}
                                    className="rounded py-1.5 text-[10px] font-medium transition"
                                    style={trigger === opt.id ? {
                                        background: 'var(--editor-accent)',
                                        color: '#fff',
                                        border: '1px solid var(--editor-accent)',
                                    } : {
                                        background: 'var(--editor-surface-raised)',
                                        color: 'var(--editor-text-muted)',
                                        border: '1px solid var(--editor-border)',
                                    }}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>

                        {/* Scroll-trigger note — preview not available in editor */}
                        {trigger === 'scroll' && (
                            <p className="text-[9px] leading-4" style={{ color: 'var(--editor-text-faint)' }}>
                                Scroll animation visible on published page only.
                            </p>
                        )}

                        {/* Duration */}
                        <AnimField label="Duration">
                            <input
                                type="text"
                                value={duration}
                                onChange={(e) => setDuration(e.target.value)}
                                className="w-full rounded px-2 py-1 text-xs outline-none"
                                style={{ background: 'var(--editor-surface-raised)', border: '1px solid var(--editor-border)', color: 'var(--editor-text)' }}
                                placeholder="0.6s"
                            />
                        </AnimField>

                        {/* Delay */}
                        <AnimField label="Delay">
                            <input
                                type="text"
                                value={delay}
                                onChange={(e) => setDelay(e.target.value)}
                                className="w-full rounded px-2 py-1 text-xs outline-none"
                                style={{ background: 'var(--editor-surface-raised)', border: '1px solid var(--editor-border)', color: 'var(--editor-text)' }}
                                placeholder="0s"
                            />
                        </AnimField>

                        {/* Easing */}
                        <AnimField label="Easing">
                            <select
                                value={easing}
                                onChange={(e) => setEasing(e.target.value)}
                                className="w-full rounded px-2 py-1 text-xs outline-none"
                                style={{ background: 'var(--editor-surface-raised)', border: '1px solid var(--editor-border)', color: 'var(--editor-text)' }}
                            >
                                {ANIMATION_EASINGS.map((e) => (
                                    <option key={e.id} value={e.id}>{e.label}</option>
                                ))}
                            </select>
                        </AnimField>
                    </>
                )}
            </div>
        </div>
    );
}

function AnimField({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="flex items-center gap-2">
            <span className="w-14 shrink-0 text-[9px] font-medium" style={{ color: 'var(--editor-text-faint)' }}>{label}</span>
            <div className="flex-1">{children}</div>
        </div>
    );
}
