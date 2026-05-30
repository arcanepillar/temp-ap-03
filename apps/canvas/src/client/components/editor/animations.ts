/**
 * @module client/components/editor/animations
 * CSS animation presets for Canvas blocks.
 *
 * Animations are stored as data-ap-animation* attributes on GrapesJS components.
 * The same CSS is injected into the editor iframe (for preview) and prepended to
 * compiledCss at publish time, so published pages get static animation rules with
 * no additional runtime cost for CSS-only (on-load) animations.
 *
 * Scroll-triggered animations use `data-ap-animation-trigger="scroll"` and require
 * the runtime script (ap-editor-v1.js) to add the `is-visible` class via
 * IntersectionObserver. For on-load animations, no runtime JS is needed.
 */

export interface AnimationPreset {
    id: string;
    label: string;
}

export const ANIMATION_PRESETS: AnimationPreset[] = [
    { id: 'fade-in',    label: 'Fade In' },
    { id: 'slide-up',   label: 'Slide Up' },
    { id: 'slide-down', label: 'Slide Down' },
    { id: 'slide-left', label: 'Slide Left' },
    { id: 'slide-right', label: 'Slide Right' },
    { id: 'zoom-in',    label: 'Zoom In' },
    { id: 'bounce-in',  label: 'Bounce In' },
];

export const ANIMATION_EASINGS = [
    { id: 'ease-out',    label: 'Ease Out (default)' },
    { id: 'ease-in',     label: 'Ease In' },
    { id: 'ease-in-out', label: 'Ease In Out' },
    { id: 'linear',      label: 'Linear' },
];

/**
 * Static CSS injected into the editor canvas preview and prepended to published
 * page CSS. Uses CSS custom properties for per-element duration/delay/easing
 * overrides written by AnimationPanel onto the component's inline style.
 *
 * On-load: `[data-ap-animation="..."]` triggers immediately.
 * On-scroll: `[data-ap-animation][data-ap-animation-trigger="scroll"]` waits for
 *   the runtime to add the `is-visible` class via IntersectionObserver.
 */
export const ANIMATION_CSS = `
@keyframes ap-fade-in {
  from { opacity: 0; }
  to   { opacity: 1; }
}
@keyframes ap-slide-up {
  from { opacity: 0; transform: translateY(24px); }
  to   { opacity: 1; transform: translateY(0); }
}
@keyframes ap-slide-down {
  from { opacity: 0; transform: translateY(-24px); }
  to   { opacity: 1; transform: translateY(0); }
}
@keyframes ap-slide-left {
  from { opacity: 0; transform: translateX(24px); }
  to   { opacity: 1; transform: translateX(0); }
}
@keyframes ap-slide-right {
  from { opacity: 0; transform: translateX(-24px); }
  to   { opacity: 1; transform: translateX(0); }
}
@keyframes ap-zoom-in {
  from { opacity: 0; transform: scale(0.92); }
  to   { opacity: 1; transform: scale(1); }
}
@keyframes ap-bounce-in {
  0%   { opacity: 0; transform: scale(0.85); }
  60%  { opacity: 1; transform: scale(1.04); }
  80%  { transform: scale(0.97); }
  100% { transform: scale(1); }
}

/* On-load trigger — plays immediately on page render. */
[data-ap-animation]:not([data-ap-animation-trigger="scroll"]) {
  animation-name: var(--_ap-anim-name, none);
  animation-duration: var(--ap-anim-duration, 0.6s);
  animation-delay: var(--ap-anim-delay, 0s);
  animation-timing-function: var(--ap-anim-easing, ease-out);
  animation-fill-mode: both;
}
[data-ap-animation="fade-in"]:not([data-ap-animation-trigger="scroll"])    { --_ap-anim-name: ap-fade-in; }
[data-ap-animation="slide-up"]:not([data-ap-animation-trigger="scroll"])   { --_ap-anim-name: ap-slide-up; }
[data-ap-animation="slide-down"]:not([data-ap-animation-trigger="scroll"]) { --_ap-anim-name: ap-slide-down; }
[data-ap-animation="slide-left"]:not([data-ap-animation-trigger="scroll"]) { --_ap-anim-name: ap-slide-left; }
[data-ap-animation="slide-right"]:not([data-ap-animation-trigger="scroll"]){ --_ap-anim-name: ap-slide-right; }
[data-ap-animation="zoom-in"]:not([data-ap-animation-trigger="scroll"])    { --_ap-anim-name: ap-zoom-in; }
[data-ap-animation="bounce-in"]:not([data-ap-animation-trigger="scroll"])  { --_ap-anim-name: ap-bounce-in; }

/* Scroll trigger — hidden by default, revealed by runtime adding .is-visible. */
[data-ap-animation][data-ap-animation-trigger="scroll"] {
  opacity: 0;
}
[data-ap-animation][data-ap-animation-trigger="scroll"].is-visible {
  animation-name: var(--_ap-anim-name, none);
  animation-duration: var(--ap-anim-duration, 0.6s);
  animation-delay: var(--ap-anim-delay, 0s);
  animation-timing-function: var(--ap-anim-easing, ease-out);
  animation-fill-mode: both;
}
[data-ap-animation="fade-in"][data-ap-animation-trigger="scroll"].is-visible    { --_ap-anim-name: ap-fade-in; }
[data-ap-animation="slide-up"][data-ap-animation-trigger="scroll"].is-visible   { --_ap-anim-name: ap-slide-up; }
[data-ap-animation="slide-down"][data-ap-animation-trigger="scroll"].is-visible { --_ap-anim-name: ap-slide-down; }
[data-ap-animation="slide-left"][data-ap-animation-trigger="scroll"].is-visible { --_ap-anim-name: ap-slide-left; }
[data-ap-animation="slide-right"][data-ap-animation-trigger="scroll"].is-visible{ --_ap-anim-name: ap-slide-right; }
[data-ap-animation="zoom-in"][data-ap-animation-trigger="scroll"].is-visible    { --_ap-anim-name: ap-zoom-in; }
[data-ap-animation="bounce-in"][data-ap-animation-trigger="scroll"].is-visible  { --_ap-anim-name: ap-bounce-in; }
`.trim();
