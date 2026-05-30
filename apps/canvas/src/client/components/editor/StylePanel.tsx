/**
 * @module client/components/editor/StylePanel
 * Custom React style panel for the Canvas editor.
 *
 * Replaces the GrapesJS default style manager DOM output with a purpose-built
 * React UI that matches modern page builder standards:
 *   - Box model diagram for margin/padding with visual handles
 *   - Segmented controls for text alignment, flex direction, display mode
 *   - Compact 2-column property grid with inline unit selectors
 *   - Brand color swatches above the standard color input
 *   - Better typography controls (font weight as button group)
 *
 * Reads and writes styles via the GrapesJS CSS Composer API:
 *   - Read: `editor.StyleManager.getSelected()` → get the active CSS rule
 *   - Write: `editor.Css.setRule(selector, { property: value })`
 *
 * The GrapesJS style manager is still initialized (so GrapesJS state is consistent)
 * but its DOM container is hidden — Canvas owns all visible style UI here.
 */
import { useCallback, useEffect, useState } from 'react';
import type { Editor as GrapesEditor, Component } from 'grapesjs';
import type { CanvasDesignTokens } from '@/lib/design-tokens';
import { ColorInput } from '../ColorInput';

// ── Types ─────────────────────────────────────────────────────────────────────

type StyleMap = Record<string, string>;

interface StylePanelProps {
    editor: GrapesEditor | null;
    component: Component | null;
    designTokens?: CanvasDesignTokens | null;
    /** Active pseudo-state — set by PseudoStatePanel. Empty string = normal. */
    pseudoState?: string;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

/**
 * Gets the current CSS rule selector for the selected component.
 * Canvas always writes to an ap-c-* class rule, never inline styles.
 */
function getComponentSelector(component: Component): string | null {
    const classes = component.getClasses() as string[];
    const apClass = classes.find((c) => c.startsWith('ap-c-'));
    return apClass ? `.${apClass}` : null;
}

/** Reads all CSS properties for a selector from the GrapesJS CSS Composer. */
function readStyles(editor: GrapesEditor, selector: string, pseudoState: string): StyleMap {
    const fullSelector = pseudoState ? `${selector}${pseudoState}` : selector;
    const rule = editor.Css.getRule(fullSelector);
    if (!rule) return {};
    return rule.getStyle() as StyleMap;
}

/** Writes a CSS property to the GrapesJS CSS Composer. */
function writeStyle(
    editor: GrapesEditor,
    selector: string,
    pseudoState: string,
    property: string,
    value: string,
): void {
    const fullSelector = pseudoState ? `${selector}${pseudoState}` : selector;
    // Use setRule with the addStyles flag so it merges rather than replaces.
    const rule = editor.Css.setRule(fullSelector, { [property]: value }, { addStyles: true });
    // Remove the property if the value is empty (clearing a style).
    if (!value.trim()) {
        const style = rule.getStyle() as StyleMap;
        delete style[property];
        rule.setStyle(style);
    }
    editor.trigger('change');
}

/** Parses a CSS shorthand like "10px 20px" into [top, right, bottom, left]. */
function parseSpacing(value: string): [string, string, string, string] {
    const parts = value.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return ['', '', '', ''];
    if (parts.length === 1) return [parts[0], parts[0], parts[0], parts[0]];
    if (parts.length === 2) return [parts[0], parts[1], parts[0], parts[1]];
    if (parts.length === 3) return [parts[0], parts[1], parts[2], parts[1]];
    return [parts[0], parts[1], parts[2], parts[3]];
}


// ── Main component ─────────────────────────────────────────────────────────────

export function StylePanel({ editor, component, designTokens, pseudoState = '' }: StylePanelProps) {
    const [styles, setStyles] = useState<StyleMap>({});
    const [openSections, setOpenSections] = useState<Set<string>>(
        new Set(['typography', 'colors', 'spacing', 'size', 'border', 'layout']),
    );

    // Sync styles from GrapesJS whenever selection or pseudo-state changes.
    const syncStyles = useCallback(() => {
        if (!editor || !component) { setStyles({}); return; }
        const selector = getComponentSelector(component);
        if (!selector) { setStyles({}); return; }
        setStyles(readStyles(editor, selector, pseudoState));
    }, [editor, component, pseudoState]);

    useEffect(() => {
        syncStyles();
    }, [syncStyles]);

    // Re-sync when GrapesJS fires style change events.
    useEffect(() => {
        if (!editor) return;
        const handler = () => syncStyles();
        editor.on('component:selected style:target change', handler);
        return () => { editor.off('component:selected style:target change', handler); };
    }, [editor, syncStyles]);

    const set = useCallback((property: string, value: string) => {
        if (!editor || !component) return;
        const selector = getComponentSelector(component);
        if (!selector) return;
        writeStyle(editor, selector, pseudoState, property, value);
        setStyles((prev) => value.trim() ? { ...prev, [property]: value } : (() => {
            const next = { ...prev };
            delete next[property];
            return next;
        })());
    }, [editor, component, pseudoState]);

    function toggleSection(id: string) {
        setOpenSections((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    }

    if (!component) {
        return null;
    }

    const brandColors = designTokens ? [
        { label: 'Primary', value: designTokens.colors.primary },
        { label: 'Secondary', value: designTokens.colors.secondary },
        { label: 'Accent', value: designTokens.colors.accent },
        { label: 'Text', value: designTokens.colors.text },
        { label: 'Background', value: designTokens.colors.background },
    ] : [];

    const fontOptions = [
        'Inter, sans-serif',
        'system-ui, sans-serif',
        'Georgia, serif',
        '"Times New Roman", serif',
        'Arial, sans-serif',
        '"Helvetica Neue", Helvetica, sans-serif',
        'Verdana, sans-serif',
        '"Courier New", monospace',
        ...(designTokens?.typography.bodyFont && designTokens.typography.bodyFont !== 'Inter, sans-serif'
            ? [designTokens.typography.bodyFont] : []),
        ...(designTokens?.typography.headingFont && designTokens.typography.headingFont !== designTokens.typography.bodyFont
            ? [designTokens.typography.headingFont] : []),
        ...(designTokens?.typography.customFonts ?? []).map((f) => `"${f}", sans-serif`),
    ];

    return (
        <div className="flex flex-col">
            {/* Typography */}
            <Section id="typography" label="Typography" open={openSections.has('typography')} onToggle={toggleSection}>
                {/* Font family */}
                <Row label="Font">
                    <select
                        value={styles['font-family'] ?? ''}
                        onChange={(e) => set('font-family', e.target.value)}
                        className="w-full rounded text-[11px] px-1.5 py-1 outline-none"
                        style={{ background: 'var(--editor-surface-raised)', border: '1px solid var(--editor-border)', color: 'var(--editor-text)' }}
                    >
                        <option value="">— inherit —</option>
                        {[...new Set(fontOptions)].map((f) => (
                            <option key={f} value={f}>{f.split(',')[0].replace(/"/g, '')}</option>
                        ))}
                    </select>
                </Row>

                {/* Font size + line-height in one row */}
                <div className="grid grid-cols-2 gap-1.5 px-3 pb-1">
                    <div>
                        <label className="mb-1 block text-[9px] font-medium uppercase tracking-wider" style={{ color: 'var(--editor-text-faint)' }}>Size</label>
                        <CssInput value={styles['font-size'] ?? ''} onChange={(v) => set('font-size', v)} placeholder="16px" />
                    </div>
                    <div>
                        <label className="mb-1 block text-[9px] font-medium uppercase tracking-wider" style={{ color: 'var(--editor-text-faint)' }}>Line height</label>
                        <CssInput value={styles['line-height'] ?? ''} onChange={(v) => set('line-height', v)} placeholder="1.5" />
                    </div>
                </div>

                {/* Font weight — segmented button group */}
                <Row label="Weight">
                    <SegmentGroup
                        value={styles['font-weight'] ?? ''}
                        onChange={(v) => set('font-weight', v)}
                        options={[
                            { label: '300', value: '300' },
                            { label: '400', value: '400', title: 'Regular' },
                            { label: '500', value: '500', title: 'Medium' },
                            { label: '600', value: '600', title: 'Semi-bold' },
                            { label: '700', value: '700', title: 'Bold' },
                            { label: '800', value: '800' },
                        ]}
                    />
                </Row>

                {/* Text align — icon segments */}
                <Row label="Align">
                    <SegmentGroup
                        value={styles['text-align'] ?? ''}
                        onChange={(v) => set('text-align', v)}
                        options={[
                            { label: '⬛', value: 'left', title: 'Left' },
                            { label: '▬', value: 'center', title: 'Center' },
                            { label: '▮', value: 'right', title: 'Right' },
                            { label: '█', value: 'justify', title: 'Justify' },
                        ]}
                    />
                </Row>

                {/* Font style + text decoration */}
                <div className="grid grid-cols-2 gap-1.5 px-3 pb-2">
                    <div>
                        <label className="mb-1 block text-[9px] font-medium uppercase tracking-wider" style={{ color: 'var(--editor-text-faint)' }}>Style</label>
                        <SegmentGroup
                            value={styles['font-style'] ?? ''}
                            onChange={(v) => set('font-style', v)}
                            options={[
                                { label: 'N', value: 'normal', title: 'Normal' },
                                { label: 'I', value: 'italic', title: 'Italic' },
                            ]}
                        />
                    </div>
                    <div>
                        <label className="mb-1 block text-[9px] font-medium uppercase tracking-wider" style={{ color: 'var(--editor-text-faint)' }}>Decoration</label>
                        <SegmentGroup
                            value={styles['text-decoration'] ?? ''}
                            onChange={(v) => set('text-decoration', v)}
                            options={[
                                { label: 'N', value: 'none', title: 'None' },
                                { label: 'U', value: 'underline', title: 'Underline' },
                                { label: 'T', value: 'line-through', title: 'Strike-through' },
                            ]}
                        />
                    </div>
                </div>

                <Row label="Letter spacing">
                    <CssInput value={styles['letter-spacing'] ?? ''} onChange={(v) => set('letter-spacing', v)} placeholder="0em" />
                </Row>
            </Section>

            {/* Colors */}
            <Section id="colors" label="Colors" open={openSections.has('colors')} onToggle={toggleSection}>
                <Row label="Text color">
                    <ColorField
                        value={styles['color'] ?? ''}
                        onChange={(v) => set('color', v)}
                        brandColors={brandColors}
                    />
                </Row>
                <Row label="Background">
                    <ColorField
                        value={styles['background-color'] ?? ''}
                        onChange={(v) => set('background-color', v)}
                        brandColors={brandColors}
                    />
                </Row>
                <Row label="Opacity">
                    <div className="flex items-center gap-2">
                        <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.01}
                            value={styles['opacity'] !== undefined ? parseFloat(styles['opacity']) : 1}
                            onChange={(e) => set('opacity', e.target.value)}
                            className="flex-1 accent-[var(--editor-accent)]"
                        />
                        <span className="w-8 text-right text-[10px]" style={{ color: 'var(--editor-text-muted)' }}>
                            {Math.round((styles['opacity'] !== undefined ? parseFloat(styles['opacity']) : 1) * 100)}%
                        </span>
                    </div>
                </Row>
            </Section>

            {/* Spacing — box model diagram */}
            <Section id="spacing" label="Spacing" open={openSections.has('spacing')} onToggle={toggleSection}>
                <BoxModel
                    marginValue={styles['margin'] ?? ''}
                    paddingValue={styles['padding'] ?? ''}
                    marginTop={styles['margin-top'] ?? ''}
                    marginRight={styles['margin-right'] ?? ''}
                    marginBottom={styles['margin-bottom'] ?? ''}
                    marginLeft={styles['margin-left'] ?? ''}
                    paddingTop={styles['padding-top'] ?? ''}
                    paddingRight={styles['padding-right'] ?? ''}
                    paddingBottom={styles['padding-bottom'] ?? ''}
                    paddingLeft={styles['padding-left'] ?? ''}
                    onMarginChange={(side, value) => set(`margin-${side}`, value)}
                    onPaddingChange={(side, value) => set(`padding-${side}`, value)}
                />
            </Section>

            {/* Size */}
            <Section id="size" label="Size" open={openSections.has('size')} onToggle={toggleSection}>
                <div className="grid grid-cols-2 gap-1.5 px-3 pb-2">
                    {[
                        ['width', 'Width'], ['height', 'Height'],
                        ['min-width', 'Min W'], ['max-width', 'Max W'],
                        ['min-height', 'Min H'], ['max-height', 'Max H'],
                    ].map(([prop, label]) => (
                        <div key={prop}>
                            <label className="mb-1 block text-[9px] font-medium uppercase tracking-wider" style={{ color: 'var(--editor-text-faint)' }}>{label}</label>
                            <CssInput value={styles[prop] ?? ''} onChange={(v) => set(prop, v)} placeholder="auto" />
                        </div>
                    ))}
                </div>
                <Row label="Overflow">
                    <SegmentGroup
                        value={styles['overflow'] ?? ''}
                        onChange={(v) => set('overflow', v)}
                        options={[
                            { label: 'auto', value: 'auto' },
                            { label: 'hidden', value: 'hidden' },
                            { label: 'scroll', value: 'scroll' },
                            { label: 'visible', value: 'visible' },
                        ]}
                    />
                </Row>
            </Section>

            {/* Layout */}
            <Section id="layout" label="Layout" open={openSections.has('layout')} onToggle={toggleSection}>
                <Row label="Display">
                    <SegmentGroup
                        value={styles['display'] ?? ''}
                        onChange={(v) => set('display', v)}
                        options={[
                            { label: 'block', value: 'block' },
                            { label: 'flex', value: 'flex' },
                            { label: 'grid', value: 'grid' },
                            { label: 'none', value: 'none' },
                            { label: 'inline', value: 'inline' },
                        ]}
                    />
                </Row>

                {/* Flex controls — only shown when display is flex */}
                {styles['display'] === 'flex' && (
                    <>
                        <Row label="Direction">
                            <SegmentGroup
                                value={styles['flex-direction'] ?? ''}
                                onChange={(v) => set('flex-direction', v)}
                                options={[
                                    { label: '→', value: 'row', title: 'Row' },
                                    { label: '↓', value: 'column', title: 'Column' },
                                    { label: '←', value: 'row-reverse', title: 'Row reverse' },
                                    { label: '↑', value: 'column-reverse', title: 'Column reverse' },
                                ]}
                            />
                        </Row>
                        <Row label="Justify">
                            <SegmentGroup
                                value={styles['justify-content'] ?? ''}
                                onChange={(v) => set('justify-content', v)}
                                options={[
                                    { label: '|←', value: 'flex-start', title: 'Start' },
                                    { label: '|▬|', value: 'center', title: 'Center' },
                                    { label: '→|', value: 'flex-end', title: 'End' },
                                    { label: '↔', value: 'space-between', title: 'Space between' },
                                    { label: '⟺', value: 'space-around', title: 'Space around' },
                                ]}
                            />
                        </Row>
                        <Row label="Align">
                            <SegmentGroup
                                value={styles['align-items'] ?? ''}
                                onChange={(v) => set('align-items', v)}
                                options={[
                                    { label: '⊤', value: 'flex-start', title: 'Start' },
                                    { label: '⊡', value: 'center', title: 'Center' },
                                    { label: '⊥', value: 'flex-end', title: 'End' },
                                    { label: '≡', value: 'stretch', title: 'Stretch' },
                                ]}
                            />
                        </Row>
                        <Row label="Wrap">
                            <SegmentGroup
                                value={styles['flex-wrap'] ?? ''}
                                onChange={(v) => set('flex-wrap', v)}
                                options={[
                                    { label: 'nowrap', value: 'nowrap' },
                                    { label: 'wrap', value: 'wrap' },
                                ]}
                            />
                        </Row>
                        <Row label="Gap">
                            <CssInput value={styles['gap'] ?? ''} onChange={(v) => set('gap', v)} placeholder="0px" />
                        </Row>
                    </>
                )}

                {/* Position */}
                <Row label="Position">
                    <SegmentGroup
                        value={styles['position'] ?? ''}
                        onChange={(v) => set('position', v)}
                        options={[
                            { label: 'static', value: 'static' },
                            { label: 'relative', value: 'relative' },
                            { label: 'absolute', value: 'absolute' },
                            { label: 'fixed', value: 'fixed' },
                            { label: 'sticky', value: 'sticky' },
                        ]}
                    />
                </Row>

                {styles['position'] && styles['position'] !== 'static' && (
                    <div className="grid grid-cols-2 gap-1.5 px-3 pb-2">
                        {[['top', 'Top'], ['right', 'Right'], ['bottom', 'Bottom'], ['left', 'Left']].map(([p, l]) => (
                            <div key={p}>
                                <label className="mb-1 block text-[9px] font-medium uppercase tracking-wider" style={{ color: 'var(--editor-text-faint)' }}>{l}</label>
                                <CssInput value={styles[p] ?? ''} onChange={(v) => set(p, v)} placeholder="auto" />
                            </div>
                        ))}
                        <div>
                            <label className="mb-1 block text-[9px] font-medium uppercase tracking-wider" style={{ color: 'var(--editor-text-faint)' }}>Z-index</label>
                            <CssInput value={styles['z-index'] ?? ''} onChange={(v) => set('z-index', v)} placeholder="auto" />
                        </div>
                    </div>
                )}
            </Section>

            {/* Border & Effects */}
            <Section id="border" label="Border & Effects" open={openSections.has('border')} onToggle={toggleSection}>
                <Row label="Radius">
                    <CssInput value={styles['border-radius'] ?? ''} onChange={(v) => set('border-radius', v)} placeholder="0px" />
                </Row>
                <Row label="Border">
                    <div className="flex gap-1.5">
                        <CssInput
                            value={styles['border-width'] ?? ''}
                            onChange={(v) => set('border-width', v)}
                            placeholder="0px"
                            className="w-16 shrink-0"
                        />
                        <select
                            value={styles['border-style'] ?? 'solid'}
                            onChange={(e) => set('border-style', e.target.value)}
                            className="rounded text-[11px] px-1 py-1 outline-none"
                            style={{ background: 'var(--editor-surface-raised)', border: '1px solid var(--editor-border)', color: 'var(--editor-text)' }}
                        >
                            {['none', 'solid', 'dashed', 'dotted', 'double'].map((s) => (
                                <option key={s} value={s}>{s}</option>
                            ))}
                        </select>
                        <ColorSwatch
                            value={styles['border-color'] ?? ''}
                            onChange={(v) => set('border-color', v)}
                        />
                    </div>
                </Row>
                <Row label="Box shadow">
                    <CssInput
                        value={styles['box-shadow'] ?? ''}
                        onChange={(v) => set('box-shadow', v)}
                        placeholder="0 4px 12px rgba(0,0,0,.1)"
                    />
                </Row>
                <div className="px-3 pb-2 flex gap-1.5">
                    <button
                        className="rounded px-2 py-1 text-[10px] transition"
                        style={{ background: 'var(--editor-surface-raised)', border: '1px solid var(--editor-border)', color: 'var(--editor-text-muted)' }}
                        onClick={() => set('box-shadow', '0 1px 3px rgba(0,0,0,.1)')}
                        title="Small shadow preset"
                    >
                        sm
                    </button>
                    <button
                        className="rounded px-2 py-1 text-[10px] transition"
                        style={{ background: 'var(--editor-surface-raised)', border: '1px solid var(--editor-border)', color: 'var(--editor-text-muted)' }}
                        onClick={() => set('box-shadow', '0 4px 12px rgba(0,0,0,.12)')}
                        title="Medium shadow preset"
                    >
                        md
                    </button>
                    <button
                        className="rounded px-2 py-1 text-[10px] transition"
                        style={{ background: 'var(--editor-surface-raised)', border: '1px solid var(--editor-border)', color: 'var(--editor-text-muted)' }}
                        onClick={() => set('box-shadow', '0 16px 40px rgba(0,0,0,.16)')}
                        title="Large shadow preset"
                    >
                        lg
                    </button>
                    <button
                        className="rounded px-2 py-1 text-[10px] transition"
                        style={{ background: 'var(--editor-surface-raised)', border: '1px solid var(--editor-border)', color: 'var(--editor-text-muted)' }}
                        onClick={() => set('box-shadow', 'none')}
                        title="No shadow"
                    >
                        none
                    </button>
                </div>
            </Section>
        </div>
    );
}

// ── Sub-components ─────────────────────────────────────────────────────────────

/** Collapsible style section header. */
function Section({
    id, label, open, onToggle, children,
}: {
    id: string; label: string; open: boolean; onToggle: (id: string) => void; children: React.ReactNode;
}) {
    return (
        <div style={{ borderBottom: '1px solid var(--editor-border)' }}>
            <button
                type="button"
                onClick={() => onToggle(id)}
                className="flex w-full items-center justify-between px-3 py-2 text-left transition"
                style={{ background: 'var(--editor-surface-raised)' }}
            >
                <span className="text-[9px] font-bold uppercase tracking-widest" style={{ color: 'var(--editor-text-muted)' }}>
                    {label}
                </span>
                <span className="text-[10px]" style={{ color: 'var(--editor-text-faint)' }}>
                    {open ? '−' : '+'}
                </span>
            </button>
            {open && <div className="py-1">{children}</div>}
        </div>
    );
}

/** Label + right-side control row. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="flex items-center gap-2 px-3 pb-2">
            <label className="w-20 shrink-0 text-[10px] font-medium" style={{ color: 'var(--editor-text-muted)' }}>
                {label}
            </label>
            <div className="min-w-0 flex-1">{children}</div>
        </div>
    );
}

/** CSS value input with unit awareness (px, %, rem, em, vh, vw). */
function CssInput({
    value, onChange, placeholder, className = '',
}: {
    value: string; onChange: (v: string) => void; placeholder?: string; className?: string;
}) {
    return (
        <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className={`w-full rounded px-1.5 py-1 text-[11px] outline-none transition ${className}`}
            style={{
                background: 'var(--editor-surface-raised)',
                border: '1px solid var(--editor-border)',
                color: 'var(--editor-text)',
            }}
            onFocus={(e) => { e.currentTarget.style.borderColor = 'var(--editor-accent)'; }}
            onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--editor-border)'; }}
        />
    );
}

/** Compact button group for mutually exclusive values. */
function SegmentGroup({
    value, onChange, options,
}: {
    value: string;
    onChange: (v: string) => void;
    options: { label: string; value: string; title?: string }[];
}) {
    return (
        <div
            className="flex overflow-hidden rounded"
            style={{ border: '1px solid var(--editor-border)' }}
        >
            {options.map((opt) => {
                const isActive = value === opt.value;
                return (
                    <button
                        key={opt.value}
                        type="button"
                        title={opt.title ?? opt.value}
                        onClick={() => onChange(isActive ? '' : opt.value)}
                        className="flex-1 px-1.5 py-1 text-[10px] font-medium transition"
                        style={isActive
                            ? { background: 'var(--editor-accent)', color: '#fff' }
                            : { background: 'var(--editor-surface-raised)', color: 'var(--editor-text-muted)', borderLeft: '1px solid var(--editor-border)' }
                        }
                    >
                        {opt.label}
                    </button>
                );
            })}
        </div>
    );
}

/** Color input with brand swatches — uses the shared ColorInput (Sketch picker). */
function ColorField({
    value, onChange, brandColors,
}: {
    value: string;
    onChange: (v: string) => void;
    brandColors: { label: string; value: string }[];
}) {
    return (
        <ColorInput
            value={value.startsWith('#') ? value : '#000000'}
            onChange={onChange}
            swatches={brandColors.map((bc) => bc.value)}
        />
    );
}

/** Compact swatch-only picker for secondary colour fields (e.g. border-color). */
function ColorSwatch({ value, onChange }: { value: string; onChange: (v: string) => void }) {
    return (
        <ColorInput
            value={value.startsWith('#') ? value : '#000000'}
            onChange={onChange}
            compact
        />
    );
}

/**
 * Visual box model diagram for margin and padding.
 * Shows a nested box layout (margin → border → padding → content) with
 * editable fields on each side. Clicking a side field focuses it for edit.
 */
function BoxModel({
    marginValue, paddingValue,
    marginTop, marginRight, marginBottom, marginLeft,
    paddingTop, paddingRight, paddingBottom, paddingLeft,
    onMarginChange, onPaddingChange,
}: {
    marginValue: string; paddingValue: string;
    marginTop: string; marginRight: string; marginBottom: string; marginLeft: string;
    paddingTop: string; paddingRight: string; paddingBottom: string; paddingLeft: string;
    onMarginChange: (side: string, value: string) => void;
    onPaddingChange: (side: string, value: string) => void;
}) {
    // Resolve shorthand → individual values as fallback.
    const [mT, mR, mB, mL] = parseSpacing(marginValue);
    const [pT, pR, pB, pL] = parseSpacing(paddingValue);

    const resolvedM = {
        top: marginTop || mT,
        right: marginRight || mR,
        bottom: marginBottom || mB,
        left: marginLeft || mL,
    };
    const resolvedP = {
        top: paddingTop || pT,
        right: paddingRight || pR,
        bottom: paddingBottom || pB,
        left: paddingLeft || pL,
    };

    return (
        <div className="px-3 pb-3">
            {/* Labels */}
            <div className="mb-2 flex justify-between text-[9px] font-bold uppercase tracking-wider" style={{ color: 'var(--editor-text-faint)' }}>
                <span>Margin</span>
                <span>Padding</span>
            </div>

            {/* Outer margin box */}
            <div
                className="relative rounded p-3"
                style={{ background: 'rgb(99 102 241 / 0.06)', border: '1px dashed rgb(99 102 241 / 0.3)' }}
            >
                {/* Margin label */}
                <span className="absolute left-1 top-0.5 text-[8px] font-bold uppercase tracking-widest" style={{ color: 'rgb(99 102 241 / 0.6)' }}>M</span>

                {/* Margin top */}
                <div className="flex justify-center mb-1">
                    <BoxSideInput value={resolvedM.top} onChange={(v) => onMarginChange('top', v)} placeholder="0" />
                </div>

                <div className="flex items-center gap-1">
                    {/* Margin left */}
                    <BoxSideInput value={resolvedM.left} onChange={(v) => onMarginChange('left', v)} placeholder="0" />

                    {/* Inner padding box */}
                    <div
                        className="relative flex-1 rounded p-2"
                        style={{ background: 'rgb(16 185 129 / 0.06)', border: '1px dashed rgb(16 185 129 / 0.3)' }}
                    >
                        <span className="absolute left-1 top-0.5 text-[8px] font-bold uppercase tracking-widest" style={{ color: 'rgb(16 185 129 / 0.6)' }}>P</span>

                        {/* Padding top */}
                        <div className="flex justify-center mb-1">
                            <BoxSideInput value={resolvedP.top} onChange={(v) => onPaddingChange('top', v)} placeholder="0" accent="green" />
                        </div>

                        <div className="flex items-center gap-1">
                            <BoxSideInput value={resolvedP.left} onChange={(v) => onPaddingChange('left', v)} placeholder="0" accent="green" />

                            {/* Content box */}
                            <div
                                className="flex flex-1 items-center justify-center rounded text-[9px] font-medium py-2"
                                style={{ background: 'var(--editor-surface-hover)', color: 'var(--editor-text-faint)', minHeight: 32 }}
                            >
                                content
                            </div>

                            <BoxSideInput value={resolvedP.right} onChange={(v) => onPaddingChange('right', v)} placeholder="0" accent="green" />
                        </div>

                        {/* Padding bottom */}
                        <div className="flex justify-center mt-1">
                            <BoxSideInput value={resolvedP.bottom} onChange={(v) => onPaddingChange('bottom', v)} placeholder="0" accent="green" />
                        </div>
                    </div>

                    {/* Margin right */}
                    <BoxSideInput value={resolvedM.right} onChange={(v) => onMarginChange('right', v)} placeholder="0" />
                </div>

                {/* Margin bottom */}
                <div className="flex justify-center mt-1">
                    <BoxSideInput value={resolvedM.bottom} onChange={(v) => onMarginChange('bottom', v)} placeholder="0" />
                </div>
            </div>
        </div>
    );
}

/** A tiny editable input for one side of the box model. */
function BoxSideInput({
    value, onChange, placeholder, accent = 'indigo',
}: {
    value: string; onChange: (v: string) => void; placeholder?: string; accent?: 'indigo' | 'green';
}) {
    const accentColor = accent === 'green' ? 'rgb(16 185 129)' : 'rgb(99 102 241)';
    return (
        <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className="w-10 rounded text-center text-[10px] py-0.5 outline-none transition"
            style={{
                background: 'var(--editor-surface)',
                border: '1px solid var(--editor-border)',
                color: 'var(--editor-text)',
            }}
            onFocus={(e) => { e.currentTarget.style.borderColor = accentColor; e.currentTarget.style.boxShadow = `0 0 0 1px ${accentColor}40`; }}
            onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--editor-border)'; e.currentTarget.style.boxShadow = ''; }}
        />
    );
}
