/**
 * @module client/blocks/thumbnails
 * Inline SVG layout sketch thumbnails for the Canvas block panel.
 *
 * Each thumbnail is a 56×40 SVG wireframe that visually communicates the block's
 * layout at a glance — rows of rectangles represent content zones rather than
 * generic icons. This matches the UX pattern used by Webflow, Elementor, and
 * Framer where merchants understand block structure before dropping.
 *
 * Usage: pass the exported string directly as the `media` property in a GrapesJS
 * block definition. GrapesJS renders `media` as innerHTML in the block panel.
 *
 * Sizing: 56×40 viewBox, rendered at width="100%" inside a 40px cell.
 * Colors: zinc-600 (#52525b) for shapes, zinc-700 (#3f3f46) for subdivisions.
 * All shapes use rx="2" for slight rounding consistent with the panel card style.
 */

const S = 'stroke="#52525b"';
const F = 'fill="#52525b"';
const FL = 'fill="#3f3f46"';  // lighter fill for subdivisions

/** Shared SVG wrapper — 56×40 viewBox. */
function svg(content: string) {
    return `<svg viewBox="0 0 56 40" fill="none" xmlns="http://www.w3.org/2000/svg" width="100%">${content}</svg>`;
}

// ── General Content ───────────────────────────────────────────────────────────

/** Hero: full-width tall block + centered text lines + button */
export const THUMB_HERO = svg(
    `<rect x="1" y="1" width="54" height="38" rx="2" ${F} opacity=".18"/>
     <rect x="14" y="7" width="28" height="4" rx="1" ${F} opacity=".6"/>
     <rect x="18" y="14" width="20" height="2.5" rx="1" ${F} opacity=".35"/>
     <rect x="22" y="20" width="12" height="5" rx="1.5" ${F} opacity=".55"/>`,
);

/** Split Section: two equal columns */
export const THUMB_SPLIT = svg(
    `<rect x="1" y="4" width="25" height="32" rx="2" ${F} opacity=".22"/>
     <rect x="30" y="4" width="25" height="32" rx="2" ${F} opacity=".22"/>
     <rect x="33" y="9" width="16" height="3" rx="1" ${F} opacity=".5"/>
     <rect x="33" y="15" width="12" height="2" rx="1" ${F} opacity=".3"/>
     <rect x="33" y="20" width="10" height="2" rx="1" ${F} opacity=".3"/>
     <rect x="4" y="9" width="19" height="14" rx="1.5" ${F} opacity=".35"/>`,
);

/** Rich Text: text lines */
export const THUMB_RICH_TEXT = svg(
    `<rect x="1" y="5" width="30" height="4" rx="1" ${F} opacity=".5"/>
     <rect x="1" y="13" width="54" height="2.5" rx="1" ${F} opacity=".3"/>
     <rect x="1" y="18" width="50" height="2.5" rx="1" ${F} opacity=".3"/>
     <rect x="1" y="23" width="44" height="2.5" rx="1" ${F} opacity=".3"/>
     <rect x="1" y="28" width="30" height="2.5" rx="1" ${F} opacity=".3"/>`,
);

/** Image: single rectangle with mountain icon suggestion */
export const THUMB_IMAGE = svg(
    `<rect x="1" y="4" width="54" height="32" rx="2" ${F} opacity=".22"/>
     <circle cx="14" cy="14" r="4" ${F} opacity=".35"/>
     <path d="M4 30 L16 18 L26 26 L36 16 L52 30Z" ${F} opacity=".3"/>`,
);

/** Gallery: 2×2 image grid */
export const THUMB_GALLERY = svg(
    `<rect x="1" y="4" width="25" height="15" rx="2" ${F} opacity=".3"/>
     <rect x="30" y="4" width="25" height="15" rx="2" ${F} opacity=".3"/>
     <rect x="1" y="22" width="25" height="15" rx="2" ${F} opacity=".3"/>
     <rect x="30" y="22" width="25" height="15" rx="2" ${F} opacity=".3"/>`,
);

/** Video: rectangle with play triangle */
export const THUMB_VIDEO = svg(
    `<rect x="1" y="4" width="54" height="32" rx="2" ${F} opacity=".22"/>
     <circle cx="28" cy="20" r="9" ${F} opacity=".3"/>
     <path d="M24 16 L24 24 L34 20Z" ${F} opacity=".55"/>`,
);

/** Button: centered pill */
export const THUMB_BUTTON = svg(
    `<rect x="14" y="13" width="28" height="14" rx="6" ${F} opacity=".45"/>
     <rect x="18" y="18" width="20" height="3" rx="1" ${F} opacity=".6"/>`,
);

/** Columns: 1–4, show 3-column default */
export const THUMB_COLUMNS = svg(
    `<rect x="1" y="6" width="16" height="28" rx="2" ${F} opacity=".22"/>
     <rect x="20" y="6" width="16" height="28" rx="2" ${F} opacity=".22"/>
     <rect x="39" y="6" width="16" height="28" rx="2" ${F} opacity=".22"/>
     <rect x="3" y="9" width="12" height="3" rx="1" ${F} opacity=".4"/>
     <rect x="22" y="9" width="12" height="3" rx="1" ${F} opacity=".4"/>
     <rect x="41" y="9" width="12" height="3" rx="1" ${F} opacity=".4"/>`,
);

/** Tabs: tab bar + content area */
export const THUMB_TABS = svg(
    `<rect x="1" y="1" width="16" height="7" rx="1.5" ${F} opacity=".45"/>
     <rect x="20" y="1" width="16" height="7" rx="1.5" ${F} opacity=".2"/>
     <rect x="39" y="1" width="16" height="7" rx="1.5" ${F} opacity=".2"/>
     <rect x="1" y="11" width="54" height="28" rx="2" ${F} opacity=".18"/>
     <rect x="4" y="16" width="30" height="3" rx="1" ${F} opacity=".35"/>
     <rect x="4" y="22" width="24" height="2.5" rx="1" ${F} opacity=".25"/>`,
);

/** Icon Feature Grid: 3-column icon+text */
export const THUMB_ICON_GRID = svg(
    `<circle cx="9" cy="10" r="5" ${F} opacity=".3"/>
     <circle cx="28" cy="10" r="5" ${F} opacity=".3"/>
     <circle cx="47" cy="10" r="5" ${F} opacity=".3"/>
     <rect x="2" y="18" width="14" height="2.5" rx="1" ${F} opacity=".3"/>
     <rect x="21" y="18" width="14" height="2.5" rx="1" ${F} opacity=".3"/>
     <rect x="40" y="18" width="14" height="2.5" rx="1" ${F} opacity=".3"/>
     <rect x="2" y="23" width="14" height="2" rx="1" ${F} opacity=".2"/>
     <rect x="21" y="23" width="14" height="2" rx="1" ${F} opacity=".2"/>
     <rect x="40" y="23" width="14" height="2" rx="1" ${F} opacity=".2"/>`,
);

/** Divider / Spacer */
export const THUMB_DIVIDER = svg(
    `<line x1="1" y1="20" x2="55" y2="20" ${S} stroke-width="1.5" opacity=".5"/>`,
);

/** Map: rectangle with pin */
export const THUMB_MAP = svg(
    `<rect x="1" y="4" width="54" height="32" rx="2" ${F} opacity=".22"/>
     <path d="M28 10 C24 10 21 13 21 17 C21 22 28 30 28 30 C28 30 35 22 35 17 C35 13 32 10 28 10Z" ${F} opacity=".45"/>
     <circle cx="28" cy="17" r="3" fill="#fff" opacity=".7"/>`,
);

/** Form embed: input rows + submit button */
export const THUMB_FORM_EMBED = svg(
    `<rect x="1" y="7" width="54" height="7" rx="1.5" ${F} opacity=".22"/>
     <rect x="1" y="18" width="54" height="7" rx="1.5" ${F} opacity=".22"/>
     <rect x="16" y="29" width="24" height="8" rx="3" ${F} opacity=".45"/>`,
);

/** Custom HTML: code brackets */
export const THUMB_CUSTOM_HTML = svg(
    `<path d="M18 14 L10 20 L18 26" ${S} stroke-width="2" stroke-linecap="round" opacity=".55"/>
     <path d="M38 14 L46 20 L38 26" ${S} stroke-width="2" stroke-linecap="round" opacity=".55"/>
     <path d="M24 28 L32 12" ${S} stroke-width="1.5" opacity=".35"/>`,
);

// ── Ecommerce ─────────────────────────────────────────────────────────────────

/** Announcement Bar: full-width thin strip */
export const THUMB_ANNOUNCEMENT = svg(
    `<rect x="1" y="14" width="54" height="12" rx="2" ${F} opacity=".45"/>
     <rect x="10" y="18" width="28" height="2.5" rx="1" ${F} opacity=".7"/>
     <rect x="49" y="16" width="5" height="8" rx="1" ${F} opacity=".25"/>`,
);

/** Countdown Timer: digit boxes */
export const THUMB_COUNTDOWN = svg(
    `<rect x="2" y="4" width="54" height="32" rx="2" ${F} opacity=".15"/>
     <rect x="4" y="10" width="10" height="12" rx="2" ${F} opacity=".35"/>
     <rect x="16" y="10" width="10" height="12" rx="2" ${F} opacity=".35"/>
     <rect x="30" y="10" width="10" height="12" rx="2" ${F} opacity=".35"/>
     <rect x="42" y="10" width="10" height="12" rx="2" ${F} opacity=".35"/>
     <rect x="5" y="26" width="8" height="2" rx="1" ${F} opacity=".25"/>
     <rect x="17" y="26" width="8" height="2" rx="1" ${F} opacity=".25"/>
     <rect x="31" y="26" width="8" height="2" rx="1" ${F} opacity=".25"/>
     <rect x="43" y="26" width="8" height="2" rx="1" ${F} opacity=".25"/>`,
);

/** Trust Badges: 4 icon+label pairs */
export const THUMB_TRUST = svg(
    `<circle cx="9" cy="15" r="5" ${F} opacity=".35"/>
     <circle cx="28" cy="15" r="5" ${F} opacity=".35"/>
     <circle cx="47" cy="15" r="5" ${F} opacity=".35"/>
     <rect x="2" y="24" width="14" height="2" rx="1" ${F} opacity=".3"/>
     <rect x="21" y="24" width="14" height="2" rx="1" ${F} opacity=".3"/>
     <rect x="40" y="24" width="14" height="2" rx="1" ${F} opacity=".3"/>`,
);

/** Promo Banner: full-width image overlay + CTA */
export const THUMB_PROMO = svg(
    `<rect x="1" y="4" width="54" height="32" rx="2" ${F} opacity=".22"/>
     <rect x="8" y="9" width="40" height="4" rx="1" ${F} opacity=".45"/>
     <rect x="14" y="16" width="28" height="2.5" rx="1" ${F} opacity=".3"/>
     <rect x="18" y="23" width="20" height="7" rx="3" ${F} opacity=".45"/>`,
);

/** Testimonials: 3 review cards */
export const THUMB_TESTIMONIALS = svg(
    `<rect x="1" y="4" width="16" height="32" rx="2" ${F} opacity=".2"/>
     <rect x="20" y="4" width="16" height="32" rx="2" ${F} opacity=".2"/>
     <rect x="39" y="4" width="16" height="32" rx="2" ${F} opacity=".2"/>
     <rect x="3" y="8" width="12" height="2" rx="1" ${F} opacity=".4"/>
     <rect x="22" y="8" width="12" height="2" rx="1" ${F} opacity=".4"/>
     <rect x="41" y="8" width="12" height="2" rx="1" ${F} opacity=".4"/>
     <rect x="3" y="14" width="12" height="12" rx="1" ${FL} opacity=".25"/>
     <rect x="22" y="14" width="12" height="12" rx="1" ${FL} opacity=".25"/>
     <rect x="41" y="14" width="12" height="12" rx="1" ${FL} opacity=".25"/>`,
);

/** FAQ Accordion: stacked rows with chevrons */
export const THUMB_FAQ = svg(
    `<rect x="1" y="4" width="54" height="8" rx="2" ${F} opacity=".3"/>
     <rect x="1" y="15" width="54" height="8" rx="2" ${F} opacity=".2"/>
     <rect x="1" y="26" width="54" height="8" rx="2" ${F} opacity=".2"/>
     <path d="M48 7 L51 9 L48 11" ${S} stroke-width="1.2" stroke-linecap="round" opacity=".5"/>
     <path d="M48 18 L51 20 L48 22" ${S} stroke-width="1.2" stroke-linecap="round" opacity=".35"/>
     <path d="M48 29 L51 31 L48 33" ${S} stroke-width="1.2" stroke-linecap="round" opacity=".35"/>`,
);

// ── BC Products ───────────────────────────────────────────────────────────────

/** Product Card: image + text + price + button */
export const THUMB_PRODUCT_CARD = svg(
    `<rect x="8" y="2" width="40" height="22" rx="2" ${F} opacity=".25"/>
     <rect x="12" y="27" width="22" height="2.5" rx="1" ${F} opacity=".45"/>
     <rect x="12" y="32" width="14" height="2" rx="1" ${F} opacity=".35"/>
     <rect x="30" y="31" width="14" height="5" rx="2" ${F} opacity=".45"/>`,
);

/** Product Grid: 2×2 cards */
export const THUMB_PRODUCT_GRID = svg(
    `<rect x="1" y="2" width="25" height="16" rx="2" ${F} opacity=".22"/>
     <rect x="30" y="2" width="25" height="16" rx="2" ${F} opacity=".22"/>
     <rect x="1" y="22" width="25" height="16" rx="2" ${F} opacity=".22"/>
     <rect x="30" y="22" width="25" height="16" rx="2" ${F} opacity=".22"/>
     <rect x="3" y="20" width="12" height="1.5" rx="1" ${F} opacity=".3"/>
     <rect x="32" y="20" width="12" height="1.5" rx="1" ${F} opacity=".3"/>`,
);

/** Category Tiles: 3 tiles with labels */
export const THUMB_CATEGORY_TILES = svg(
    `<rect x="1" y="4" width="16" height="20" rx="2" ${F} opacity=".3"/>
     <rect x="20" y="4" width="16" height="20" rx="2" ${F} opacity=".3"/>
     <rect x="39" y="4" width="16" height="20" rx="2" ${F} opacity=".3"/>
     <rect x="2" y="27" width="14" height="2.5" rx="1" ${F} opacity=".4"/>
     <rect x="21" y="27" width="14" height="2.5" rx="1" ${F} opacity=".4"/>
     <rect x="40" y="27" width="14" height="2.5" rx="1" ${F} opacity=".4"/>`,
);

/** Brand Logo Strip: horizontal row of boxes */
export const THUMB_BRAND_STRIP = svg(
    `<rect x="1" y="12" width="54" height="16" rx="2" ${F} opacity=".15"/>
     <rect x="4" y="16" width="10" height="8" rx="1.5" ${F} opacity=".3"/>
     <rect x="17" y="16" width="10" height="8" rx="1.5" ${F} opacity=".3"/>
     <rect x="30" y="16" width="10" height="8" rx="1.5" ${F} opacity=".3"/>
     <rect x="43" y="16" width="10" height="8" rx="1.5" ${F} opacity=".3"/>`,
);

/** Product Badges: sale/new labels row */
export const THUMB_PRODUCT_BADGES = svg(
    `<rect x="1" y="12" width="14" height="16" rx="6" ${F} opacity=".45"/>
     <rect x="18" y="12" width="10" height="16" rx="6" ${F} opacity=".3"/>
     <rect x="31" y="12" width="22" height="16" rx="6" ${F} opacity=".3"/>`,
);

/** Blog posts: two-column cards with image + text rows */
export const THUMB_BLOG_POSTS = svg(
    `<rect x="1" y="4" width="26" height="14" rx="2" ${F} opacity=".25"/>
     <rect x="1" y="20" width="18" height="3" rx="1" ${F} opacity=".4"/>
     <rect x="1" y="25" width="24" height="2" rx="1" ${F} opacity=".25"/>
     <rect x="30" y="4" width="26" height="14" rx="2" ${F} opacity=".25"/>
     <rect x="30" y="20" width="18" height="3" rx="1" ${F} opacity=".4"/>
     <rect x="30" y="25" width="24" height="2" rx="1" ${F} opacity=".25"/>`,
);

/** Category Showcase: full-width image block with overlay text and CTA */
export const THUMB_CATEGORY_SHOWCASE = svg(
    `<rect x="1" y="1" width="54" height="30" rx="2" ${F} opacity=".2"/>
     <rect x="8" y="22" width="20" height="3" rx="1" ${F} opacity=".5"/>
     <rect x="8" y="27" width="13" height="2" rx="1" ${F} opacity=".35"/>
     <rect x="8" y="32" width="10" height="5" rx="2" ${F} opacity=".4"/>`,
);

/** Featured Products with Sort: grid with a sort badge in header */
export const THUMB_FEATURED_PRODUCTS = svg(
    `<rect x="1" y="1" width="25" height="4" rx="1" ${F} opacity=".45"/>
     <rect x="40" y="1" width="15" height="4" rx="1.5" ${F} opacity=".25"/>
     <rect x="1" y="8" width="16" height="14" rx="2" ${F} opacity=".25"/>
     <rect x="20" y="8" width="16" height="14" rx="2" ${F} opacity=".25"/>
     <rect x="39" y="8" width="16" height="14" rx="2" ${F} opacity=".25"/>
     <rect x="1" y="24" width="10" height="2" rx="1" ${F} opacity=".4"/>
     <rect x="20" y="24" width="10" height="2" rx="1" ${F} opacity=".4"/>
     <rect x="39" y="24" width="10" height="2" rx="1" ${F} opacity=".4"/>`,
);

// ── Templates ─────────────────────────────────────────────────────────────────

/** Template: full-page wireframe with nav + sections */
export const THUMB_TEMPLATE = svg(
    `<rect x="1" y="1" width="54" height="6" rx="1.5" ${F} opacity=".35"/>
     <rect x="1" y="10" width="54" height="12" rx="2" ${F} opacity=".2"/>
     <rect x="1" y="25" width="25" height="13" rx="2" ${F} opacity=".18"/>
     <rect x="30" y="25" width="25" height="13" rx="2" ${F} opacity=".18"/>`,
);
