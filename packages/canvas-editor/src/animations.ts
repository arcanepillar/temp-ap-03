/**
 * @module animations
 * Canvas-owned animation presets. Values are stored as data attributes and CSS
 * variables so both the editor preview and published HTML stay deterministic.
 */

export interface AnimationPreset {
  id: string;
  label: string;
}

export const ANIMATION_PRESETS: AnimationPreset[] = [
  { id: 'fade-in', label: 'Fade In' },
  { id: 'slide-up', label: 'Slide Up' },
  { id: 'slide-down', label: 'Slide Down' },
  { id: 'slide-left', label: 'Slide Left' },
  { id: 'slide-right', label: 'Slide Right' },
  { id: 'zoom-in', label: 'Zoom In' },
  { id: 'bounce-in', label: 'Bounce In' },
];

export const ANIMATION_EASINGS = [
  { id: 'ease-out', label: 'Ease Out' },
  { id: 'ease-in', label: 'Ease In' },
  { id: 'ease-in-out', label: 'Ease In Out' },
  { id: 'linear', label: 'Linear' },
];

export const ANIMATION_STYLE_SECTOR = {
  id: 'canvas-animation',
  name: 'Animation',
  open: false,
  properties: [
    { id: 'ap-animation', property: 'data-ap-animation', type: 'select' },
    { id: 'ap-animation-trigger', property: 'data-ap-animation-trigger', type: 'select' },
    { id: 'ap-animation-duration', property: '--ap-anim-duration', type: 'base' },
    { id: 'ap-animation-delay', property: '--ap-anim-delay', type: 'base' },
    { id: 'ap-animation-easing', property: '--ap-anim-easing', type: 'select' },
  ],
} as const;

export const ANIMATION_CSS = `
@keyframes ap-fade-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes ap-slide-up { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: translateY(0); } }
@keyframes ap-slide-down { from { opacity: 0; transform: translateY(-24px); } to { opacity: 1; transform: translateY(0); } }
@keyframes ap-slide-left { from { opacity: 0; transform: translateX(24px); } to { opacity: 1; transform: translateX(0); } }
@keyframes ap-slide-right { from { opacity: 0; transform: translateX(-24px); } to { opacity: 1; transform: translateX(0); } }
@keyframes ap-zoom-in { from { opacity: 0; transform: scale(0.92); } to { opacity: 1; transform: scale(1); } }
@keyframes ap-bounce-in { 0% { opacity: 0; transform: scale(0.85); } 60% { opacity: 1; transform: scale(1.04); } 80% { transform: scale(0.97); } 100% { transform: scale(1); } }
[data-ap-animation]:not([data-ap-animation-trigger="scroll"]) {
  animation-name: var(--_ap-anim-name, none);
  animation-duration: var(--ap-anim-duration, 0.6s);
  animation-delay: var(--ap-anim-delay, 0s);
  animation-timing-function: var(--ap-anim-easing, ease-out);
  animation-fill-mode: both;
}
[data-ap-animation="fade-in"] { --_ap-anim-name: ap-fade-in; }
[data-ap-animation="slide-up"] { --_ap-anim-name: ap-slide-up; }
[data-ap-animation="slide-down"] { --_ap-anim-name: ap-slide-down; }
[data-ap-animation="slide-left"] { --_ap-anim-name: ap-slide-left; }
[data-ap-animation="slide-right"] { --_ap-anim-name: ap-slide-right; }
[data-ap-animation="zoom-in"] { --_ap-anim-name: ap-zoom-in; }
[data-ap-animation="bounce-in"] { --_ap-anim-name: ap-bounce-in; }
[data-ap-animation][data-ap-animation-trigger="scroll"] { opacity: 0; }
[data-ap-animation][data-ap-animation-trigger="scroll"].is-visible {
  animation-name: var(--_ap-anim-name, none);
  animation-duration: var(--ap-anim-duration, 0.6s);
  animation-delay: var(--ap-anim-delay, 0s);
  animation-timing-function: var(--ap-anim-easing, ease-out);
  animation-fill-mode: both;
}
`.trim();

/** Returns true when compiled output needs the Canvas animation CSS/runtime. */
export function usesCanvasAnimations(html: string): boolean {
  return /\bdata-ap-animation=/.test(html);
}

/** Returns true when published output needs the tiny scroll-trigger runtime. */
export function usesScrollTriggeredAnimations(html: string): boolean {
  return /\bdata-ap-animation-trigger=["']scroll["']/.test(html);
}

/** Prepends animation CSS only for projects that use animation attributes. */
export function withAnimationCss(html: string, css: string): string {
  return usesCanvasAnimations(html) ? `${ANIMATION_CSS}\n\n${css}` : css;
}

/**
 * Tiny storefront runtime for scroll-triggered animations. It is intentionally
 * standalone so apps can upload it to R2 or inline it in a smoke fixture.
 */
export const ANIMATION_RUNTIME_JS = `
(() => {
  const nodes = Array.from(document.querySelectorAll('[data-ap-animation][data-ap-animation-trigger="scroll"]'));
  if (!nodes.length) return;
  if (!('IntersectionObserver' in window)) {
    nodes.forEach((node) => node.classList.add('is-visible'));
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    }
  }, { threshold: 0.2 });
  nodes.forEach((node) => observer.observe(node));
})();
`.trim();

/** Builds a runtime script tag only when scroll-triggered animations are present. */
export function buildAnimationRuntimeTag(html: string, runtimeUrl: string): string {
  return usesScrollTriggeredAnimations(html) ? `<script src="${runtimeUrl}" defer></script>` : '';
}
