/**
 * @module responsive-styles
 * Canvas-owned responsive style values. The editor stores tablet/mobile style
 * maps on components as encoded data attributes; publish converts those maps
 * into deterministic media-query CSS so storefront pages do not call Canvas.
 */

export const RESPONSIVE_STYLE_ID_ATTRIBUTE = 'data-ap-style-id';
export const RESPONSIVE_STYLE_TABLET_ATTRIBUTE = 'data-ap-style-tablet';
export const RESPONSIVE_STYLE_MOBILE_ATTRIBUTE = 'data-ap-style-mobile';

export type ResponsiveStyleDevice = 'mobile' | 'tablet';

const RESPONSIVE_STYLE_MEDIA: Record<ResponsiveStyleDevice, string> = {
  mobile: '@media (max-width: 480px)',
  tablet: '@media (min-width: 481px) and (max-width: 992px)',
};

const RESPONSIVE_STYLE_ATTRIBUTES: Record<ResponsiveStyleDevice, string> = {
  mobile: RESPONSIVE_STYLE_MOBILE_ATTRIBUTE,
  tablet: RESPONSIVE_STYLE_TABLET_ATTRIBUTE,
};

export const RESPONSIVE_STYLE_PROPERTIES = new Set([
  'align-items',
  'background-color',
  'border-bottom-width',
  'border-color',
  'border-left-width',
  'border-radius',
  'border-right-width',
  'border-style',
  'border-top-width',
  'box-shadow',
  'color',
  'display',
  'flex-direction',
  'font-size',
  'font-weight',
  'gap',
  'height',
  'justify-content',
  'letter-spacing',
  'line-height',
  'margin-bottom',
  'margin-left',
  'margin-right',
  'margin-top',
  'opacity',
  'padding-bottom',
  'padding-left',
  'padding-right',
  'padding-top',
  'text-align',
  'width',
]);

/** Encodes a responsive style map for safe storage in an HTML data attribute. */
export function encodeResponsiveStyleMap(styles: Record<string, string>): string {
  return encodeURIComponent(JSON.stringify(styles));
}

/** Decodes a responsive style map, ignoring malformed or non-object payloads. */
export function decodeResponsiveStyleMap(value: string): Record<string, string> {
  try {
    const parsed = JSON.parse(decodeURIComponent(value)) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

    return Object.fromEntries(Object.entries(parsed)
      .filter(([property, styleValue]) => (
        RESPONSIVE_STYLE_PROPERTIES.has(property)
        && typeof styleValue === 'string'
        && isSafeResponsiveStyleValue(styleValue)
      )));
  } catch {
    return {};
  }
}

/** Returns true when compiled output stores Canvas responsive style metadata. */
export function usesResponsiveStyles(html: string): boolean {
  return /\bdata-ap-style-(?:tablet|mobile)=/.test(html);
}

/** Appends responsive style CSS only when compiled output uses style metadata. */
export function withResponsiveStyleCss(html: string, css: string): string {
  const responsiveCss = buildResponsiveStyleCss(html);
  return responsiveCss ? `${css}\n\n${responsiveCss}` : css;
}

/** Builds media-query CSS from encoded responsive style attributes in HTML. */
export function buildResponsiveStyleCss(html: string): string {
  const blocks: string[] = [];

  for (const device of ['tablet', 'mobile'] as const) {
    const rules = extractResponsiveStyleRules(html, device);
    if (rules.length > 0) blocks.push(`${RESPONSIVE_STYLE_MEDIA[device]} {\n${rules.join('\n')}\n}`);
  }

  return blocks.join('\n\n');
}

function extractResponsiveStyleRules(html: string, device: ResponsiveStyleDevice): string[] {
  const attribute = RESPONSIVE_STYLE_ATTRIBUTES[device];
  const elementPattern = new RegExp(`<[^>]*\\b${RESPONSIVE_STYLE_ID_ATTRIBUTE}=["'][^"']+["'][^>]*\\b${attribute}=["'][^"']+["'][^>]*>|<[^>]*\\b${attribute}=["'][^"']+["'][^>]*\\b${RESPONSIVE_STYLE_ID_ATTRIBUTE}=["'][^"']+["'][^>]*>`, 'gi');
  const rules: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = elementPattern.exec(html)) !== null) {
    const element = match[0] ?? '';
    const styleId = readAttribute(element, RESPONSIVE_STYLE_ID_ATTRIBUTE);
    const styles = decodeResponsiveStyleMap(readAttribute(element, attribute));
    const declarations = Object.entries(styles).map(([property, value]) => `    ${property}: ${value};`);
    if (styleId && declarations.length > 0) {
      rules.push(`  .ap-canvas [${RESPONSIVE_STYLE_ID_ATTRIBUTE}="${escapeCssAttribute(styleId)}"] {\n${declarations.join('\n')}\n  }`);
    }
  }

  return rules;
}

function readAttribute(element: string, attribute: string): string {
  const match = new RegExp(`\\b${attribute}=["']([^"']+)["']`, 'i').exec(element);
  return unescapeHtmlAttribute(match?.[1] ?? '');
}

function isSafeResponsiveStyleValue(value: string): boolean {
  return !/javascript:|expression\s*\(|behavior\s*:|<|>/i.test(value);
}

function unescapeHtmlAttribute(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function escapeCssAttribute(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}
