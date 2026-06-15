import { describe, expect, it } from 'vitest';
import { ANIMATION_CSS, buildAnimationRuntimeTag, usesCanvasAnimations, usesScrollTriggeredAnimations, withAnimationCss } from '../animations';

describe('Canvas animations', () => {
  it('detects animation attributes and prepends CSS only when needed', () => {
    expect(usesCanvasAnimations('<div></div>')).toBe(false);
    expect(usesCanvasAnimations('<div data-ap-animation="fade-in"></div>')).toBe(true);
    expect(withAnimationCss('<div></div>', '.x{}')).toBe('.x{}');
    expect(withAnimationCss('<div data-ap-animation="fade-in"></div>', '.x{}')).toContain(ANIMATION_CSS);
  });

  it('requires runtime only for scroll-triggered animations', () => {
    expect(usesScrollTriggeredAnimations('<div data-ap-animation="fade-in"></div>')).toBe(false);
    expect(usesScrollTriggeredAnimations('<div data-ap-animation="fade-in" data-ap-animation-trigger="scroll"></div>')).toBe(true);
    expect(buildAnimationRuntimeTag('<div></div>', '/runtime.js')).toBe('');
    expect(buildAnimationRuntimeTag('<div data-ap-animation="fade-in" data-ap-animation-trigger="scroll"></div>', '/runtime.js')).toBe('<script src="/runtime.js" defer></script>');
  });
});
