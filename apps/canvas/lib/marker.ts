/**
 * @module lib/marker
 * Utilities for the `ap-editor` HTML marker that wraps Canvas-managed content
 * inside a BigCommerce page body.
 *
 * Marker format (trimmed for readability):
 * ```html
 * <!-- ap-editor:start projectId="proj_abc" revision="4" checksum="sha256:..." -->
 * <style>/* scoped compiled CSS *\/</style>
 * <div class="ap-page"><!-- compiled HTML --></div>
 * <script src="https://cdn.example.com/ap-editor-v1.js" defer></script>
 * <!-- ap-editor:end -->
 * ```
 *
 * **Checksum scope**: the SHA-256 is computed over the raw string between the
 * start and end comment tags (exclusive). This means external edits to the page
 * body *outside* the markers never trigger a false conflict warning.
 *
 * **Conflict detection**: on page load the server fetches the BC page body,
 * extracts the managed section, recomputes the SHA-256, and compares it with
 * the stored checksum. A mismatch means the page was edited outside the editor.
 */
import { createHash } from 'node:crypto';
import { JSDOM } from 'jsdom';

/** Attributes encoded in the `ap-editor:start` comment. */
export interface MarkerAttributes {
    projectId: string;
    revision: number;
    checksum: string;
}

/** Result of parsing a page body that contains the Canvas marker. */
export interface ParsedMarker {
    /** Attributes from the start comment. */
    attrs: MarkerAttributes;
    /** Raw content between start and end markers (the managed section). */
    managedSection: string;
}

/** Editable content recovered from the live Canvas marker in BigCommerce. */
export interface PublishedMarkerContent {
    /** Inner HTML of the `.ap-page` wrapper published to BigCommerce. */
    html: string;
    /** Concatenated CSS from style tags inside the managed section. */
    css: string;
}

const START_PATTERN = /<!--\s*ap-editor:start\s+([^>]+?)\s*-->/;
const END_MARKER = '<!-- ap-editor:end -->';
const RUNTIME_ATTRIBUTE_PATTERN = /\sdata-ap-(countdown|accordion|tabs|announcement)(\s|=|>)/;
const PUBLISHED_RESET_CSS = [
    '.ap-page{box-sizing:border-box;isolation:isolate;color:var(--ap-color-text,inherit);font-family:var(--ap-font-body,inherit)}',
    '.ap-page *,.ap-page *::before,.ap-page *::after{box-sizing:inherit}',
    '.ap-page :where(h1,h2,h3,h4,h5,h6,p,figure,blockquote,ul,ol,li){margin:0}',
    '.ap-page :where(img,svg,video,canvas){display:block;max-width:100%}',
    '.ap-page :where(a){color:inherit}',
    '.ap-page :where(button,input,textarea,select){font:inherit}',
].join('\n');

/**
 * Extracts and parses the Canvas-managed marker section from a BC page body.
 * Returns `null` when no marker is found (fresh page or fully external page).
 */
export function parseMarker(pageBody: string): ParsedMarker | null {
    const startMatch = START_PATTERN.exec(pageBody);
    if (!startMatch) return null;

    const attrsString = startMatch[1];
    const startIndex = startMatch.index + startMatch[0].length;
    const endIndex = pageBody.indexOf(END_MARKER, startIndex);
    if (endIndex === -1) return null;

    const managedSection = pageBody.slice(startIndex, endIndex);

    const projectId = extractAttr(attrsString, 'projectId');
    const revisionStr = extractAttr(attrsString, 'revision');
    const checksum = extractAttr(attrsString, 'checksum');

    if (!projectId || !revisionStr || !checksum) return null;

    const revision = parseInt(revisionStr, 10);
    if (Number.isNaN(revision)) return null;

    return { attrs: { projectId, revision, checksum }, managedSection };
}

/**
 * Extracts a named attribute value from the start-comment attribute string.
 * Handles both double-quoted and single-quoted values.
 *
 * Example input: `projectId="proj_abc" revision="4" checksum="sha256:..."`
 */
function extractAttr(attrsString: string, name: string): string | null {
    const re = new RegExp(`${name}=["']([^"']+)["']`);
    return re.exec(attrsString)?.[1] ?? null;
}

/**
 * Computes the SHA-256 checksum over the managed section content (the raw
 * string between start and end markers, exclusive of the comments themselves).
 * Returns the value as `sha256:<hex>` for readability in diffs and logs.
 */
export function computeChecksum(managedSection: string): string {
    const hex = createHash('sha256').update(managedSection, 'utf8').digest('hex');
    return `sha256:${hex}`;
}

/**
 * Checks whether the stored checksum still matches the current managed section.
 * A mismatch indicates the merchant (or another tool) edited the page outside Canvas.
 */
export function verifyChecksum(managedSection: string, storedChecksum: string): boolean {
    return computeChecksum(managedSection) === storedChecksum;
}

/**
 * Compares a parsed marker's live managed section against the expected checksum.
 * When BigCommerce normalizes stored HTML after PUT, the checksum attribute in
 * the comment can be stale, so callers may pass the database checksum instead.
 */
export function isMarkerCurrent(parsed: ParsedMarker, expectedChecksum = parsed.attrs.checksum): boolean {
    return computeChecksum(parsed.managedSection) === expectedChecksum;
}

/**
 * Extracts editable HTML/CSS from a live Canvas marker.
 * This is a recovery path when the canonical R2 project JSON is missing,
 * stale, or blank; the live BigCommerce body remains the merchant-visible
 * source we should never replace with an empty editor.
 */
export function extractPublishedMarkerContent(parsed: ParsedMarker): PublishedMarkerContent {
    const dom = new JSDOM(`<body>${parsed.managedSection}</body>`);
    const document = dom.window.document;
    const html = document.querySelector('.ap-page')?.innerHTML ?? '';
    const css = [...document.querySelectorAll('style')]
        .map((style) => stripPublishedResetCss(style.textContent ?? ''))
        .filter((value) => value.trim())
        .join('\n\n');
    return { html, css };
}

/**
 * Removes Canvas's published reset from live-marker recovery.
 * The reset is injected again during publish, so storing it in project CSS
 * would duplicate system rules after a recovery load.
 */
function stripPublishedResetCss(css: string): string {
    const trimmed = css.trim();
    if (trimmed === PUBLISHED_RESET_CSS) return '';
    if (trimmed.startsWith(`${PUBLISHED_RESET_CSS}\n\n`)) {
        return trimmed.slice(PUBLISHED_RESET_CSS.length).trimStart();
    }
    return css;
}

/**
 * Returns true when compiled Canvas HTML contains a block that needs the shared
 * storefront runtime. Static pages avoid the extra script entirely.
 */
export function needsRuntimeScript(compiledHtml: string): boolean {
    return RUNTIME_ATTRIBUTE_PATTERN.test(compiledHtml);
}

/** HTML badge appended to Free-tier published pages. Plain anchor, no JS. */
const FREE_TIER_BADGE =
    '<div class="ap-badge" style="text-align:center;padding:12px;font-family:sans-serif;font-size:11px;color:#6b7280">' +
    'Built with <a href="https://arcaneandpillar.com/canvas" target="_blank" rel="noopener noreferrer" ' +
    'style="color:#6366f1;text-decoration:none">Canvas</a></div>';

export interface BuildMarkerOptions {
    projectId: string;
    revision: number;
    /** Compiled HTML from GrapesJS `getHtml()` — will be wrapped in `.ap-page`. */
    compiledHtml: string;
    /** Compiled CSS from GrapesJS `getCss()` — will be scoped inside `<style>`. */
    compiledCss: string;
    /** Public CDN URL for the shared Canvas runtime JS file. */
    runtimeScriptUrl: string;
    /**
     * When true, the "Built with Canvas" badge is appended to the published HTML.
     * Always true for Free tier — the badge is the only attribution requirement.
     */
    includeBadge?: boolean;
}

/**
 * Builds the full managed section string, including the start/end comment markers
 * with all attributes. The checksum is computed over the inner content.
 *
 * Inserting this string into a BC page body replaces (or creates) the managed section.
 */
export function buildMarker(opts: BuildMarkerOptions): string {
    const { projectId, revision, compiledHtml, compiledCss, runtimeScriptUrl, includeBadge } = opts;

    // Append the badge to the compiled HTML before building inner content.
    const finalHtml = includeBadge ? `${compiledHtml}${FREE_TIER_BADGE}` : compiledHtml;

    // Build the inner content first so we can compute the checksum before the start comment.
    const inner = buildInnerContent(finalHtml, compiledCss, runtimeScriptUrl);
    const checksum = computeChecksum(inner);

    const startComment = `<!-- ap-editor:start projectId="${projectId}" revision="${revision}" checksum="${checksum}" -->`;
    return `${startComment}${inner}${END_MARKER}`;
}

/**
 * Replaces the existing managed section in a page body with a new one.
 * If no marker exists, appends the new marker at the end of the body.
 *
 * External content outside the markers (e.g. BC system scripts injected by the
 * theme) is preserved exactly — Canvas only owns the region it marked.
 */
export function spliceMarker(pageBody: string, newMarker: string): string {
    const startMatch = START_PATTERN.exec(pageBody);
    if (!startMatch) {
        return `${pageBody}\n${newMarker}`;
    }

    const endIndex = pageBody.indexOf(END_MARKER, startMatch.index);
    if (endIndex === -1) {
        return `${pageBody}\n${newMarker}`;
    }

    const before = pageBody.slice(0, startMatch.index);
    const after = pageBody.slice(endIndex + END_MARKER.length);
    return `${before}${newMarker}${after}`;
}

/** Builds the HTML content that lives between the start and end comment markers. */
function buildInnerContent(
    compiledHtml: string,
    compiledCss: string,
    runtimeScriptUrl: string,
): string {
    const parts: string[] = [];
    const css = [PUBLISHED_RESET_CSS, compiledCss.trim()].filter(Boolean).join('\n\n');

    parts.push(`<style>${css}</style>`);

    parts.push(`<div class="ap-page">${compiledHtml}</div>`);

    if (runtimeScriptUrl && needsRuntimeScript(compiledHtml)) {
        // defer keeps the script from blocking page render; the runtime only
        // needs to run after the DOM is parsed.
        parts.push(`<script src="${runtimeScriptUrl}" defer></script>`);
    }

    return parts.join('');
}
