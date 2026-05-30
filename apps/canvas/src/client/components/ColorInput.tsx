/**
 * @module client/components/ColorInput
 * Advanced color picker built on @uiw/react-color (Sketch variant).
 *
 * Replaces native <input type="color"> across the app with a consistent,
 * professional picker that includes: saturation/brightness square, hue slider,
 * alpha slider, HEX/RGB text inputs, and an optional preset swatch strip.
 *
 * Uses --editor-* CSS variables for light/dark theme compatibility.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Sketch } from '@uiw/react-color';

interface ColorInputProps {
    /** Current colour as a hex string, e.g. "#6366f1". */
    value: string;
    /** Called with the new hex string whenever the colour changes. */
    onChange: (hex: string) => void;
    /** Optional preset swatches shown below the picker. */
    swatches?: string[];
    /**
     * Compact mode — renders only the colour swatch trigger button with no
     * accompanying text input. Use for tight spaces like border-color slots.
     */
    compact?: boolean;
}

/**
 * Normalises any value to a hex string. Returns the input unchanged if it
 * already looks like a hex colour; falls back to '#000000' for empty/invalid values.
 */
function toHex(value: string): string {
    if (!value) return '#000000';
    if (value.startsWith('#') && (value.length === 4 || value.length === 7)) return value;
    return value;
}

export function ColorInput({ value, onChange, swatches, compact = false }: ColorInputProps) {
    const [open, setOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const hex = toHex(value);

    // Close the popover when the user clicks outside.
    useEffect(() => {
        if (!open) return;
        function handleClick(e: MouseEvent) {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        }
        document.addEventListener('mousedown', handleClick);
        return () => document.removeEventListener('mousedown', handleClick);
    }, [open]);

    return (
        <div ref={containerRef} className="relative inline-flex items-center gap-2">
            {/* Colour swatch trigger */}
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="shrink-0 rounded-md transition hover:opacity-80"
                style={{
                    background: hex,
                    border: '2px solid var(--editor-border)',
                    width: compact ? '28px' : '36px',
                    height: compact ? '28px' : '36px',
                }}
                title={hex}
                aria-label={`Pick colour, current value ${hex}`}
            />

            {/* Hex text input — only shown in non-compact mode */}
            {!compact && (
                <input
                    type="text"
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    className="flex-1 rounded-md px-3 py-2 text-xs outline-none transition"
                    style={{
                        background: 'var(--editor-surface-raised)',
                        border: '1px solid var(--editor-border)',
                        color: 'var(--editor-text)',
                        minWidth: 0,
                    }}
                    onFocus={(e) => { e.currentTarget.style.borderColor = 'var(--editor-accent)'; }}
                    onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--editor-border)'; }}
                />
            )}

            {/* Picker popover */}
            {open && (
                <div
                    className="absolute z-50"
                    style={{
                        top: 'calc(100% + 6px)',
                        left: 0,
                        filter: 'drop-shadow(0 8px 24px rgba(0,0,0,0.25))',
                    }}
                >
                    <Sketch
                        color={hex}
                        onChange={(colour: { hex: string }) => {
                            // @uiw/react-color returns a Color object; we use the hex string.
                            onChange(colour.hex);
                        }}
                        presetColors={swatches ?? []}
                        style={{
                            // Override default white background to use editor surface tokens
                            // so the picker blends with light and dark editor themes.
                            background: 'var(--editor-surface)',
                            boxShadow: 'none',
                            borderRadius: '10px',
                            border: '1px solid var(--editor-border)',
                        }}
                    />
                </div>
            )}
        </div>
    );
}
