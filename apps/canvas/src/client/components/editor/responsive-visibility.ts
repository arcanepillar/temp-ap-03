/**
 * @module client/components/editor/responsive-visibility
 * Shared breakpoint visibility contract for Canvas components.
 *
 * Visibility is stored as `data-ap-hide-*` attributes on GrapesJS components.
 * The same CSS is injected into the editor iframe and appended to published
 * CSS so BigCommerce receives static responsive behaviour without runtime JS.
 */

export const RESPONSIVE_VISIBILITY_CSS = `
@media (min-width: 993px) {
  [data-ap-hide-desktop] { display: none !important; }
}
@media (min-width: 481px) and (max-width: 992px) {
  [data-ap-hide-tablet] { display: none !important; }
}
@media (max-width: 480px) {
  [data-ap-hide-mobile] { display: none !important; }
}
`.trim();

export type ResponsiveVisibilityDevice = 'desktop' | 'tablet' | 'mobile';

export const RESPONSIVE_VISIBILITY_ATTRIBUTES: Record<ResponsiveVisibilityDevice, string> = {
    desktop: 'data-ap-hide-desktop',
    tablet: 'data-ap-hide-tablet',
    mobile: 'data-ap-hide-mobile',
};
