/**
 * @module responsive-visibility
 * Canvas-owned responsive visibility controls. Components store simple data
 * attributes while publish prepends deterministic CSS only when those
 * attributes appear in compiled HTML.
 */

export const RESPONSIVE_VISIBILITY_ATTRIBUTES = [
  'data-ap-hide-desktop',
  'data-ap-hide-tablet',
  'data-ap-hide-mobile',
] as const;

export type ResponsiveVisibilityAttribute = typeof RESPONSIVE_VISIBILITY_ATTRIBUTES[number];

export const RESPONSIVE_VISIBILITY_CSS = `
@media (min-width: 993px) {
  .ap-canvas [data-ap-hide-desktop="true"] { display: none !important; }
}
@media (min-width: 481px) and (max-width: 992px) {
  .ap-canvas [data-ap-hide-tablet="true"] { display: none !important; }
}
@media (max-width: 480px) {
  .ap-canvas [data-ap-hide-mobile="true"] { display: none !important; }
}
`.trim();

/** Returns true when compiled output uses Canvas responsive visibility flags. */
export function usesResponsiveVisibility(html: string): boolean {
  return /\bdata-ap-hide-(?:desktop|tablet|mobile)=/.test(html);
}

/** Prepends responsive visibility CSS only when the project uses visibility flags. */
export function withResponsiveVisibilityCss(html: string, css: string): string {
  return usesResponsiveVisibility(html) ? `${RESPONSIVE_VISIBILITY_CSS}\n\n${css}` : css;
}
