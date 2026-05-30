/**
 * @module lib/design-tokens
 * Store-scoped design token helpers shared by the Canvas server and client.
 *
 * Tokens are persisted as JSON on StoreSettings so they can evolve without a
 * migration for every new token category. The server converts them to CSS
 * custom properties before publish; the editor uses the same conversion for
 * preview parity.
 */

export interface CanvasDesignTokens {
    colors: {
        primary: string;
        secondary: string;
        accent: string;
        text: string;
        background: string;
    };
    typography: {
        headingFont: string;
        bodyFont: string;
        /**
         * Additional custom font names (Google Fonts or system fonts) the merchant
         * has configured. Each entry is a font-family name — no URL or hosting.
         * The editor and published pages load them via Google Fonts CDN.
         * Example: ["Playfair Display", "DM Sans"]
         */
        customFonts: string[];
    };
    layout: {
        sectionPadding: string;
        contentWidth: string;
        radius: string;
    };
}

/** Default tokens used when a store has not customized the full token set. */
export function defaultDesignTokens(
    brandColor?: string | null,
    brandFont?: string | null,
): CanvasDesignTokens {
    return {
        colors: {
            primary: brandColor || '#6366f1',
            secondary: '#0f172a',
            accent: '#f59e0b',
            text: '#111827',
            background: '#ffffff',
        },
        typography: {
            headingFont: brandFont || 'Inter, sans-serif',
            bodyFont: brandFont || 'Inter, sans-serif',
            customFonts: [],
        },
        layout: {
            sectionPadding: '64px',
            contentWidth: '1120px',
            radius: '8px',
        },
    };
}

/** Returns true for simple CSS color values supported by token color inputs. */
function isSafeColor(value: unknown): value is string {
    if (typeof value !== 'string') return false;
    return /^(#[0-9a-f]{3,8}|rgb(a)?\([^)]+\)|hsl(a)?\([^)]+\)|[a-z]+)$/i.test(value.trim());
}

/** Returns true for simple CSS length values used by layout tokens. */
function isSafeLength(value: unknown): value is string {
    if (typeof value !== 'string') return false;
    return /^-?\d+(\.\d+)?(px|rem|em|%|vw|vh|ch)$/.test(value.trim());
}

/** Returns true for font-family strings without CSS-breaking characters. */
function isSafeFont(value: unknown): value is string {
    if (typeof value !== 'string') return false;
    return value.length <= 120 && !/[{};]/.test(value);
}

/**
 * Validates and sanitizes an array of custom font names.
 * Each entry must be a short string with no CSS-injecting characters.
 * Max 10 fonts per store — enough for any reasonable brand system.
 */
function sanitizeCustomFonts(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return value
        .filter(isSafeFont)
        .map((f) => (f as string).trim())
        .filter(Boolean)
        .slice(0, 10);
}

/**
 * Builds a Google Fonts stylesheet URL for the given font names.
 * Only called when customFonts is non-empty.
 */
export function buildGoogleFontsUrl(fontNames: string[]): string | null {
    const names = fontNames.filter(Boolean);
    if (names.length === 0) return null;
    const families = names
        .map((name) => `family=${encodeURIComponent(name).replace(/%20/g, '+')}:wght@400;500;600;700`)
        .join('&');
    return `https://fonts.googleapis.com/css2?${families}&display=swap`;
}

/**
 * Normalizes untrusted JSON into the supported token shape.
 * Invalid or missing fields fall back to brand-aware defaults.
 */
export function normalizeDesignTokens(
    value: unknown,
    brandColor?: string | null,
    brandFont?: string | null,
): CanvasDesignTokens {
    const defaults = defaultDesignTokens(brandColor, brandFont);
    const input = value && typeof value === 'object'
        ? value as Partial<CanvasDesignTokens>
        : {};

    return {
        colors: {
            primary: isSafeColor(input.colors?.primary) ? input.colors.primary.trim() : defaults.colors.primary,
            secondary: isSafeColor(input.colors?.secondary) ? input.colors.secondary.trim() : defaults.colors.secondary,
            accent: isSafeColor(input.colors?.accent) ? input.colors.accent.trim() : defaults.colors.accent,
            text: isSafeColor(input.colors?.text) ? input.colors.text.trim() : defaults.colors.text,
            background: isSafeColor(input.colors?.background) ? input.colors.background.trim() : defaults.colors.background,
        },
        typography: {
            headingFont: isSafeFont(input.typography?.headingFont)
                ? input.typography.headingFont.trim()
                : defaults.typography.headingFont,
            bodyFont: isSafeFont(input.typography?.bodyFont)
                ? input.typography.bodyFont.trim()
                : defaults.typography.bodyFont,
            customFonts: sanitizeCustomFonts(input.typography?.customFonts),
        },
        layout: {
            sectionPadding: isSafeLength(input.layout?.sectionPadding)
                ? input.layout.sectionPadding.trim()
                : defaults.layout.sectionPadding,
            contentWidth: isSafeLength(input.layout?.contentWidth)
                ? input.layout.contentWidth.trim()
                : defaults.layout.contentWidth,
            radius: isSafeLength(input.layout?.radius)
                ? input.layout.radius.trim()
                : defaults.layout.radius,
        },
    };
}

/**
 * Builds CSS custom properties scoped to Canvas output.
 * When custom fonts are configured, prepends a Google Fonts @import so the
 * fonts are loaded in both the editor preview iframe and the published page.
 * The @import uses preconnect-friendly display=swap for performance.
 */
export function buildDesignTokenCss(tokens: CanvasDesignTokens): string {
    const googleFontsUrl = buildGoogleFontsUrl(tokens.typography.customFonts ?? []);
    const fontImport = googleFontsUrl
        ? `@import url('${googleFontsUrl}');\n\n`
        : '';

    return `${fontImport}.ap-page {
  --ap-color-primary: ${tokens.colors.primary};
  --ap-color-secondary: ${tokens.colors.secondary};
  --ap-color-accent: ${tokens.colors.accent};
  --ap-color-text: ${tokens.colors.text};
  --ap-color-background: ${tokens.colors.background};
  --ap-font-heading: ${tokens.typography.headingFont};
  --ap-font-body: ${tokens.typography.bodyFont};
  --ap-section-padding: ${tokens.layout.sectionPadding};
  --ap-content-width: ${tokens.layout.contentWidth};
  --ap-radius: ${tokens.layout.radius};
  --brand-color: ${tokens.colors.primary};
  --brand-font: ${tokens.typography.bodyFont};
}`;
}
