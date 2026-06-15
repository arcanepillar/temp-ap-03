/**
 * @module lib/sanitize
 * DOM-based sanitizer for Canvas published page content.
 *
 * GrapesJS output is mostly machine-generated, but Pro merchants can paste
 * custom HTML. This sanitizer therefore parses the document and enforces a
 * conservative tag, attribute, URL, CSS, and tier policy before anything is
 * written to BigCommerce storefront pages.
 */
import createDOMPurify from 'dompurify';
import { JSDOM } from 'jsdom';

const window = new JSDOM('').window;
const purifier = createDOMPurify(window as unknown as Parameters<typeof createDOMPurify>[0]);

/** CSS class selectors that identify Growth+ BigCommerce product blocks. */
const BC_PRODUCT_BLOCK_CLASSES = [
    'ap-product-card',
    'ap-product-grid',
    'ap-category-tiles',
    'ap-brand-strip',
    'ap-product-badges',
];

/** Custom HTML block class — Pro+ only. */
const CUSTOM_HTML_CLASS = 'ap-custom-html';

const BASE_ALLOWED_TAGS = [
    'a', 'abbr', 'article', 'aside', 'b', 'blockquote', 'br', 'button', 'caption',
    'cite', 'code', 'col', 'colgroup', 'div', 'em', 'figcaption', 'figure',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'iframe', 'img', 'li',
    'main', 'nav', 'ol', 'p', 'picture', 'pre', 'section', 'small', 'source',
    'span', 'strong', 'sub', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th',
    'thead', 'tr', 'u', 'ul',
];

const PRO_ALLOWED_TAGS = ['details', 'summary'];

const BASE_ALLOWED_ATTR = [
    'allow', 'allowfullscreen', 'alt', 'aria-controls', 'aria-expanded',
    'aria-hidden', 'aria-label', 'aria-labelledby', 'class', 'colspan', 'height',
    'href', 'id', 'loading', 'rel', 'rowspan', 'src', 'srcset', 'style', 'target',
    'title', 'type', 'width',
];

const CANVAS_DATA_ATTRS = [
    'data-ap-accordion', 'data-ap-active', 'data-ap-announcement',
    'data-ap-brand-ids', 'data-ap-category-ids', 'data-ap-countdown', 'data-ap-dismiss', 'data-ap-end', 'data-ap-expired',
    'data-ap-blog-post-ids', 'data-ap-columns',
    'data-ap-gallery', 'data-ap-heading', 'data-ap-hours', 'data-ap-icon',
    'data-ap-item', 'data-ap-minutes', 'data-ap-panel', 'data-ap-product',
    'data-ap-product-grid', 'data-ap-product-id', 'data-ap-product-ids',
    'data-ap-seconds', 'data-ap-tab', 'data-ap-tab-panel', 'data-ap-tabs',
    'data-ap-trigger', 'data-ap-days',
];

/**
 * CSS class selectors allowed in published stylesheet output.
 * With native GrapesJS class-first styling, merchants name their own classes
 * (e.g. "hero-section", "cta-button") rather than auto-generated ap-c-* IDs.
 * We allow any valid CSS identifier and only block known attack patterns below.
 */
const ALLOWED_CSS_CLASS_SELECTOR = /^-?[_a-zA-Z][_a-zA-Z0-9-]*$/;

/** Removes active-content declarations from inline style or stylesheet bodies. */
function sanitizeCssDeclarations(css: string): string {
    return css
        .split(';')
        .map((declaration) => declaration.trim())
        .filter(Boolean)
        .filter((declaration) => !/expression\s*\(/i.test(declaration))
        .filter((declaration) => !/@import/i.test(declaration))
        .filter((declaration) => !/url\s*\(\s*['"]?\s*javascript:/i.test(declaration))
        .join(';\n');
}

/**
 * Removes CSS declarations that can execute script or import remote CSS.
 * Inline styles are allowed because GrapesJS emits them heavily, but only after
 * removing known active-content vectors.
 */
function sanitizeStyle(style: string): string {
    return sanitizeCssDeclarations(style).replace(/\n/g, '');
}

/**
 * Returns true when a selector contains a class name outside Canvas-owned
 * namespaces. This prevents pasted custom CSS from targeting arbitrary
 * storefront classes while allowing built-in `ap-*` and generated `ap-c-*`.
 */
function hasDisallowedClassSelector(selector: string): boolean {
    const classes = selector.match(/\.(-?[_a-zA-Z]+[_a-zA-Z0-9-]*)/g) ?? [];
    return classes.some((classSelector) => {
        const className = classSelector.slice(1).toLowerCase();
        return !ALLOWED_CSS_CLASS_SELECTOR.test(className);
    });
}

/** Returns true when a selector targets element IDs instead of Canvas classes. */
function hasIdSelector(selector: string): boolean {
    return /#[A-Za-z][\w-]*/.test(selector);
}

/** Sanitizes full CSS text before it is inserted into the marker <style> tag. */
export function sanitizeCss(css: string): string {
    const escaped = css
        .replace(/<\/style/gi, '<\\/style')
        .replace(/@import[^;]+;?/gi, '');

    if (!escaped.includes('{')) return sanitizeCssDeclarations(escaped);

    return escaped.replace(/([^{}]+)\{([^{}]*)\}/g, (match, selector, body) => {
        if (hasIdSelector(selector)) return '';
        if (hasDisallowedClassSelector(selector)) return '';
        const safeBody = sanitizeCssDeclarations(body);
        return safeBody ? `${selector.trim()} {\n${safeBody}\n}` : '';
    });
}

/** Returns true when a tier may publish Growth+ BC product blocks. */
function canPublishProductBlocks(tier: string): boolean {
    return tier === 'growth' || tier === 'pro' || tier === 'agency';
}

/** Returns true when a tier may publish Pro+ custom HTML. */
function canPublishCustomHtml(tier: string): boolean {
    return tier === 'pro' || tier === 'agency';
}

/** Removes entire elements matching a class name from a parsed HTML body. */
function removeElementsByClass(document: Document, className: string): void {
    document.querySelectorAll(`.${className}`).forEach((node) => node.remove());
}

/**
 * Enforces tier gates that are easier and safer to express on a parsed DOM than
 * through regular expressions.
 */
function applyTierGates(html: string, tier: string): string {
    const dom = new JSDOM(`<body>${html}</body>`);
    const document = dom.window.document;

    if (!canPublishProductBlocks(tier)) {
        BC_PRODUCT_BLOCK_CLASSES.forEach((className) => removeElementsByClass(document, className));
    }

    if (!canPublishCustomHtml(tier)) {
        removeElementsByClass(document, CUSTOM_HTML_CLASS);
    }

    if (!canPublishCustomHtml(tier)) {
        document.querySelectorAll('details,summary').forEach((node) => {
            const parent = node.parentNode;
            if (!parent) return;
            while (node.firstChild) parent.insertBefore(node.firstChild, node);
            node.remove();
        });
    }

    document.querySelectorAll('*').forEach((node) => {
        for (const attr of [...node.attributes]) {
            const name = attr.name.toLowerCase();
            if (name === 'style') {
                const sanitized = sanitizeStyle(attr.value);
                if (sanitized) node.setAttribute('style', sanitized);
                else node.removeAttribute('style');
                continue;
            }

            if (name.startsWith('data-') && !name.startsWith('data-ap-') && !canPublishCustomHtml(tier)) {
                node.removeAttribute(attr.name);
            }
        }
    });

    return document.body.innerHTML;
}

/**
 * Sanitizes Canvas-compiled HTML for safe publication to a BC page body.
 * The tier controls feature gates only; active content is stripped for every
 * store regardless of billing tier.
 */
export function sanitizeHtml(html: string, tier: string): string {
    const clean = purifier.sanitize(html, {
        ADD_ATTR: CANVAS_DATA_ATTRS,
        ALLOWED_ATTR: BASE_ALLOWED_ATTR,
        ALLOWED_TAGS: canPublishCustomHtml(tier)
            ? [...BASE_ALLOWED_TAGS, ...PRO_ALLOWED_TAGS]
            : BASE_ALLOWED_TAGS,
        ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|\/|#|data:image\/(?:png|jpeg|gif|webp|avif);base64,)/i,
        FORBID_TAGS: ['base', 'embed', 'form', 'frame', 'frameset', 'link', 'meta', 'object', 'script', 'style'],
        KEEP_CONTENT: true,
    });

    return applyTierGates(clean, tier);
}
