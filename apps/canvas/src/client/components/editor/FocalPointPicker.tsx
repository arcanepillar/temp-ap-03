/**
 * @module client/components/editor/FocalPointPicker
 * Drag crosshair overlay for setting the CSS `object-position` of an ap-image.
 *
 * Rendered as an absolute-positioned overlay over the GrapesJS canvas iframe.
 * Syncs with the GrapesJS component model — dragging the crosshair updates the
 * selected img's `object-position` inline style in real time.
 *
 * Lifecycle:
 *   - Shown only when an `ap-image` component is selected AND it contains an <img>
 *     that already has `object-fit:cover` or `object-fit:contain` set.
 *   - Hidden on deselect, on non-ap-image selection, or when the img has no
 *     `object-fit` set (most images won't need focal-point control).
 *   - Dismiss button in the top-right corner of the overlay lets merchants hide it
 *     without deselecting the component.
 *
 * The crosshair position is expressed as a percentage of the image container dims.
 * It maps directly to CSS `object-position: {x}% {y}%`.
 *
 * Canvas iframe sizing: we read the GrapesJS canvas iframe's bounding rect to
 * position the overlay in the host document coordinate space.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Editor as GrapesEditor, Component } from 'grapesjs';
import { Crosshair, X } from 'lucide-react';

interface FocalPoint {
    x: number; // 0–100
    y: number; // 0–100
}

interface FocalPointPickerProps {
    editor: GrapesEditor | null;
}

/**
 * Parses a CSS `object-position` value into a 0–100 percentage pair.
 * Handles keyword values (top, center, bottom, left, right) and percentage strings.
 */
function parseObjectPosition(value: string): FocalPoint {
    const parts = value.trim().split(/\s+/);
    function toPercent(v: string): number {
        const keywords: Record<string, number> = {
            left: 0, top: 0, center: 50, right: 100, bottom: 100,
        };
        if (v in keywords) return keywords[v];
        return parseFloat(v) || 50;
    }
    return {
        x: toPercent(parts[0] ?? 'center'),
        y: toPercent(parts[1] ?? 'center'),
    };
}

export function FocalPointPicker({ editor }: FocalPointPickerProps) {
    const [visible, setVisible] = useState(false);
    const [dismissed, setDismissed] = useState(false);
    const [focalPoint, setFocalPoint] = useState<FocalPoint>({ x: 50, y: 50 });
    const [overlayRect, setOverlayRect] = useState<DOMRect | null>(null);
    const isDragging = useRef(false);
    const selectedRef = useRef<Component | null>(null);

    /**
     * Reads the img element's current object-position and refreshes the overlay rect.
     * Called on component:selected and before any drag operation.
     */
    const syncFromComponent = useCallback((component: Component) => {
        if (!editor) return;
        const img = component.find('img')[0];
        if (!img) { setVisible(false); return; }

        const styles = img.getStyle() as Record<string, string>;
        const objectFit = styles['object-fit'];
        // Only show focal point picker when image has object-fit set — otherwise
        // object-position has no visual effect and the control would be confusing.
        if (!objectFit || objectFit === 'fill' || objectFit === 'none') {
            setVisible(false);
            return;
        }

        const pos = styles['object-position'] ?? 'center center';
        setFocalPoint(parseObjectPosition(pos));

        // Locate the canvas iframe in the document to position the overlay.
        const iframe = document.querySelector<HTMLIFrameElement>('.gjs-frame');
        if (iframe) setOverlayRect(iframe.getBoundingClientRect());

        setDismissed(false);
        setVisible(true);
    }, [editor]);

    useEffect(() => {
        if (!editor) return;
        const ed = editor;

        function onSelect() {
            const sel = ed.getSelected();
            if (!sel || sel.get('type') !== 'ap-image') {
                selectedRef.current = null;
                setVisible(false);
                return;
            }
            selectedRef.current = sel;
            syncFromComponent(sel);
        }

        function onDeselect() {
            selectedRef.current = null;
            setVisible(false);
        }

        ed.on('component:selected', onSelect);
        ed.on('component:deselected', onDeselect);

        return () => {
            ed.off('component:selected', onSelect);
            ed.off('component:deselected', onDeselect);
        };
    }, [editor, syncFromComponent]);

    // Refresh overlay rect when the window or GrapesJS device changes.
    useEffect(() => {
        if (!editor || !visible) return;
        const ed = editor;
        function refreshRect() {
            const iframe = document.querySelector<HTMLIFrameElement>('.gjs-frame');
            if (iframe) setOverlayRect(iframe.getBoundingClientRect());
        }
        window.addEventListener('resize', refreshRect);
        ed.on('change:device', refreshRect);
        return () => {
            window.removeEventListener('resize', refreshRect);
            ed.off('change:device', refreshRect);
        };
    }, [editor, visible]);

    /** Applies the focal point to the img component's object-position style. */
    function applyFocalPoint(fp: FocalPoint) {
        const comp = selectedRef.current;
        if (!comp) return;
        const img = comp.find('img')[0];
        if (!img) return;
        img.addStyle({ 'object-position': `${Math.round(fp.x)}% ${Math.round(fp.y)}%` });
    }

    function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
        if (!overlayRect) return;
        isDragging.current = true;
        (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
        const fp = {
            x: Math.max(0, Math.min(100, ((e.clientX - overlayRect.left) / overlayRect.width) * 100)),
            y: Math.max(0, Math.min(100, ((e.clientY - overlayRect.top) / overlayRect.height) * 100)),
        };
        setFocalPoint(fp);
        applyFocalPoint(fp);
    }

    function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
        if (!isDragging.current || !overlayRect) return;
        const fp = {
            x: Math.max(0, Math.min(100, ((e.clientX - overlayRect.left) / overlayRect.width) * 100)),
            y: Math.max(0, Math.min(100, ((e.clientY - overlayRect.top) / overlayRect.height) * 100)),
        };
        setFocalPoint(fp);
        applyFocalPoint(fp);
    }

    function handlePointerUp() {
        isDragging.current = false;
    }

    if (!visible || dismissed || !overlayRect) return null;

    return (
        <div
            className="absolute z-20 cursor-crosshair"
            style={{
                left: overlayRect.left,
                top: overlayRect.top,
                width: overlayRect.width,
                height: overlayRect.height,
                position: 'fixed',
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
        >
            {/* Semi-transparent tint so the crosshair is visible over the image */}
            <div className="absolute inset-0 bg-black/20" />

            {/* Label + dismiss */}
            <div className="absolute left-2 top-2 flex items-center gap-1.5 rounded-md bg-black/60 px-2 py-1 text-[11px] text-white backdrop-blur-sm">
                <Crosshair className="h-3 w-3" />
                <span>Drag to set focal point</span>
                <button
                    onClick={(e) => { e.stopPropagation(); setDismissed(true); }}
                    className="ml-1 rounded p-0.5 hover:bg-white/20"
                    aria-label="Close focal point picker"
                >
                    <X className="h-3 w-3" />
                </button>
            </div>

            {/* Crosshair dot at focal point position */}
            <div
                className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                style={{
                    left: `${focalPoint.x}%`,
                    top: `${focalPoint.y}%`,
                }}
            >
                {/* Outer ring */}
                <div className="h-8 w-8 rounded-full border-2 border-white/80 shadow-lg" />
                {/* Center dot */}
                <div className="absolute inset-0 flex items-center justify-center">
                    <div className="h-2 w-2 rounded-full bg-white shadow" />
                </div>
                {/* Crosshair lines */}
                <div className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-white/60" />
                <div className="absolute left-0 top-1/2 h-px w-full -translate-y-1/2 bg-white/60" />
            </div>

            {/* Coordinate readout */}
            <div
                className="absolute rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-mono text-white backdrop-blur-sm pointer-events-none"
                style={{
                    left: `${focalPoint.x}%`,
                    top: `calc(${focalPoint.y}% + 20px)`,
                    transform: 'translateX(-50%)',
                }}
            >
                {Math.round(focalPoint.x)}% {Math.round(focalPoint.y)}%
            </div>
        </div>
    );
}
