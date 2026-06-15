/**
 * @module canvas-blocks
 * First-party Canvas blocks and publish CSS. These blocks replace risky plugin
 * behavior where a simple static storefront-safe implementation is enough.
 */

export const CANVAS_BLOCK_CSS = `
.ap-canvas .canvas-slider {
  display: grid;
  gap: 12px;
}
.ap-canvas .canvas-slider__track {
  display: grid;
  gap: 16px;
  grid-auto-columns: minmax(260px, 84%);
  grid-auto-flow: column;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  scrollbar-width: thin;
}
.ap-canvas .canvas-slider__slide {
  background: #f3f4f6;
  border-radius: 8px;
  min-height: 220px;
  padding: 28px;
  scroll-snap-align: start;
}
.ap-canvas .canvas-slider__slide img {
  display: block;
  height: auto;
  max-width: 100%;
}
`.trim();

/** Returns true when output contains Canvas-owned blocks that need CSS. */
export function usesCanvasBlockCss(html: string): boolean {
  return /\bclass=["'][^"']*\bcanvas-slider\b/.test(html);
}

/** Prepends first-party block CSS only when a project uses those blocks. */
export function withCanvasBlockCss(html: string, css: string): string {
  return usesCanvasBlockCss(html) ? `${CANVAS_BLOCK_CSS}\n\n${css}` : css;
}
