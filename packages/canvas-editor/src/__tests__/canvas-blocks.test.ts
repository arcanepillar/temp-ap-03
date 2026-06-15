import { describe, expect, it } from 'vitest';
import { CANVAS_BLOCK_CSS, usesCanvasBlockCss, withCanvasBlockCss } from '../canvas-blocks';

describe('Canvas-owned block CSS helpers', () => {
  it('emits slider CSS only when a Canvas slider block is used', () => {
    expect(usesCanvasBlockCss('<section></section>')).toBe(false);
    expect(withCanvasBlockCss('<section></section>', '.hero{}')).toBe('.hero{}');

    const css = withCanvasBlockCss('<section class="canvas-slider"></section>', '.hero{}');
    expect(css).toContain(CANVAS_BLOCK_CSS);
    expect(css).toContain('scroll-snap-type');
  });
});
