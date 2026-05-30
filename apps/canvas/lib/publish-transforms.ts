/**
 * @module lib/publish-transforms
 * Server-side transforms applied only to the HTML published to BigCommerce.
 *
 * GrapesJS stores editable placeholder components in project JSON. Before a
 * page body is written to BC, this module resolves BigCommerce product IDs and
 * replaces those placeholders with static storefront-ready HTML. Keeping this
 * transform server-side avoids exposing BC tokens or trusting client-supplied
 * product names/prices.
 */
import { JSDOM } from 'jsdom';
import {
    getBlogPosts,
    getBrands,
    getCategories,
    getProducts,
    getProductsSorted,
    type BCBlogPost,
    type BCBrandDetail,
    type BCCategoryDetail,
    type BCProductDetail,
    type FeaturedProductSort,
} from './services/bigcommerce';

/** Escapes text for safe insertion into HTML text and attribute contexts. */
function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/** Formats a BigCommerce numeric price as a USD string for static page output. */
function formatPrice(value: number): string {
    return new Intl.NumberFormat('en-US', {
        currency: 'USD',
        style: 'currency',
    }).format(value);
}

/** Returns the preferred image URL for a product card, falling back gracefully. */
function productImage(product: BCProductDetail): string {
    return product.images.find((image) => image.is_thumbnail)?.url_standard
        ?? product.images[0]?.url_standard
        ?? 'https://placehold.co/300x300/f1f5f9/94a3b8?text=Product';
}

/** Builds one static product card from BC catalog data. */
function renderProductCard(product: BCProductDetail): string {
    const url = product.custom_url?.url || '#';
    const price = product.sale_price ?? product.calculated_price ?? product.price;
    return `
<div class="ap-product-card" data-ap-product-id="${product.id}" style="max-width:300px;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;font-family:sans-serif">
  <a href="${escapeHtml(url)}" style="display:block">
    <img src="${escapeHtml(productImage(product))}" alt="${escapeHtml(product.name)}" style="width:100%;height:240px;object-fit:cover;display:block"/>
  </a>
  <div style="padding:16px">
    <h3 style="margin:0 0 8px;font-size:1rem;font-weight:600;line-height:1.4">
      <a href="${escapeHtml(url)}" style="color:#1e293b;text-decoration:none">${escapeHtml(product.name)}</a>
    </h3>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
      <span style="font-size:1.125rem;font-weight:700;color:#1e293b">${formatPrice(price)}</span>
      <a href="${escapeHtml(url)}" style="background:#6366f1;color:#fff;padding:8px 16px;border-radius:6px;text-decoration:none;font-size:0.8125rem;font-weight:600">View product</a>
    </div>
  </div>
</div>`.trim();
}

/** Parses comma-separated product IDs from a data attribute. */
function parseProductIds(value: string | null): number[] {
    if (!value) return [];
    return value
        .split(',')
        .map((part) => Number.parseInt(part.trim(), 10))
        .filter((id) => Number.isInteger(id) && id > 0)
        .slice(0, 24);
}

function entityUrl(entity: { custom_url?: { url: string } }): string {
    return entity.custom_url?.url || '#';
}

function renderCategoryTile(category: BCCategoryDetail): string {
    const name = escapeHtml(category.name);
    const url = escapeHtml(entityUrl(category));
    return `
<a href="${url}" style="display:block;position:relative;border-radius:12px;overflow:hidden;text-decoration:none;aspect-ratio:1;background:#e2e8f0">
  <div style="position:absolute;inset:0;background:linear-gradient(to top,rgba(0,0,0,.6),rgba(0,0,0,.08));display:flex;align-items:flex-end;padding:16px">
    <span style="color:#fff;font-weight:700;font-size:1rem">${name}</span>
  </div>
</a>`.trim();
}

function renderBrandLogo(brand: BCBrandDetail): string {
    const name = escapeHtml(brand.name);
    const url = escapeHtml(entityUrl(brand));
    const image = brand.image_url
        ? `<img src="${escapeHtml(brand.image_url)}" alt="${name}" style="height:36px;width:auto;object-fit:contain;filter:grayscale(1);opacity:0.7"/>`
        : `<span style="font-weight:700;color:#64748b">${name}</span>`;
    return `<a href="${url}" style="display:inline-flex;align-items:center;text-decoration:none">${image}</a>`;
}

/** Formats an ISO date string as a human-readable published date. */
function formatBlogDate(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

/** Builds one static blog post card from BC blog post data. */
function renderBlogPostCard(post: BCBlogPost): string {
    const url = escapeHtml(post.url || '/blog');
    const title = escapeHtml(post.title);
    const excerpt = escapeHtml(post.summary || '');
    const date = escapeHtml(formatBlogDate(post.published_date));
    const img = post.thumbnail_path
        ? `<img class="ap-blog-post__img" src="${escapeHtml(post.thumbnail_path)}" alt="${title}" loading="lazy"/>`
        : `<div class="ap-blog-post__img" style="background:#f1f5f9;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:0.875rem">No image</div>`;
    return `
<article class="ap-blog-post">
  <a class="ap-blog-post__img-link" href="${url}">${img}</a>
  <div class="ap-blog-post__body">
    ${date ? `<time class="ap-blog-post__date">${date}</time>` : ''}
    <h3 class="ap-blog-post__title"><a href="${url}">${title}</a></h3>
    ${excerpt ? `<p class="ap-blog-post__excerpt">${excerpt}</p>` : ''}
    <a class="ap-blog-post__read-more" href="${url}">Read more →</a>
  </div>
</article>`.trim();
}

/**
 * Builds a single full-width category showcase section from BC catalog data.
 * The overlay layout (image + text + CTA) mirrors the editor scaffold so the
 * published output looks consistent with the draft preview.
 */
function renderCategoryShowcase(category: BCCategoryDetail, ctaLabel: string): string {
    const name = escapeHtml(category.name);
    const url = escapeHtml(entityUrl(category));
    const cta = escapeHtml(ctaLabel || 'Shop now');
    return `
<div class="ap-category-showcase__inner">
  <div style="width:100%;height:480px;background:linear-gradient(135deg,#e2e8f0,#cbd5e1);display:flex;align-items:center;justify-content:center">
    <span style="color:#94a3b8;font-size:1rem">${name}</span>
  </div>
  <div style="position:absolute;inset:0;background:linear-gradient(to right,rgba(0,0,0,.65) 40%,rgba(0,0,0,.1));display:flex;flex-direction:column;justify-content:center;padding:48px;max-width:600px">
    <p style="margin:0 0 8px;font-size:0.8125rem;font-weight:600;color:rgba(255,255,255,.7);text-transform:uppercase;letter-spacing:0.1em">Shop the collection</p>
    <h2 style="margin:0 0 12px;font-size:2.25rem;font-weight:800;color:#fff;line-height:1.15">${name}</h2>
    <a href="${url}" style="display:inline-flex;align-items:center;gap:6px;background:#6366f1;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:700;font-size:0.9375rem;width:fit-content">${cta} →</a>
  </div>
</div>`.trim();
}

/**
 * Builds a product grid identical to the manual product grid but labelled with
 * a sort-order badge — used by the Featured Products (sort-driven) block.
 */
function renderFeaturedProductsGrid(products: BCProductDetail[], heading: string): string {
    return `
<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:32px">
  <h2 style="margin:0;font-size:1.5rem;font-weight:700">${heading}</h2>
</div>
<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:20px">
  ${products.map(renderProductCard).join('')}
</div>`.trim();
}

/**
 * Replaces BC product placeholder blocks with static catalog-backed HTML.
 * Blocks without selected IDs are left untouched so drafts remain publishable
 * while the editor UI can still show placeholders.
 */
export async function renderBigCommerceProductBlocks(
    html: string,
    accessToken: string,
    storeHash: string,
): Promise<string> {
    const dom = new JSDOM(`<body>${html}</body>`);
    const document = dom.window.document;

    const ids = new Set<number>();
    document.querySelectorAll('[data-ap-product-id]').forEach((node: Element) => {
        const id = Number.parseInt(node.getAttribute('data-ap-product-id') ?? '', 10);
        if (Number.isInteger(id) && id > 0) ids.add(id);
    });
    document.querySelectorAll('[data-ap-product-ids]').forEach((node: Element) => {
        parseProductIds(node.getAttribute('data-ap-product-ids')).forEach((id) => ids.add(id));
    });

    const categoryIds = new Set<number>();
    document.querySelectorAll('[data-ap-category-ids]').forEach((node: Element) => {
        parseProductIds(node.getAttribute('data-ap-category-ids')).forEach((id) => categoryIds.add(id));
    });
    // Single-category showcase uses a singular attribute (not the multi-select tiles variant).
    document.querySelectorAll('[data-ap-category-id]:not([data-ap-category-ids])').forEach((node: Element) => {
        const id = Number.parseInt(node.getAttribute('data-ap-category-id') ?? '', 10);
        if (Number.isInteger(id) && id > 0) categoryIds.add(id);
    });

    const brandIds = new Set<number>();
    document.querySelectorAll('[data-ap-brand-ids]').forEach((node: Element) => {
        parseProductIds(node.getAttribute('data-ap-brand-ids')).forEach((id) => brandIds.add(id));
    });

    const blogPostIds = new Set<number>();
    document.querySelectorAll('[data-ap-blog-post-ids]').forEach((node: Element) => {
        parseProductIds(node.getAttribute('data-ap-blog-post-ids')).forEach((id) => blogPostIds.add(id));
    });

    // Collect featured-products nodes before the early-return so sort-driven blocks
    // still trigger even when no explicit catalog IDs are present on the page.
    const featuredNodes: Element[] = [];
    document.querySelectorAll('.ap-featured-products[data-ap-featured-products]').forEach((node: Element) => {
        featuredNodes.push(node);
    });

    if (ids.size === 0 && categoryIds.size === 0 && brandIds.size === 0 && blogPostIds.size === 0 && featuredNodes.length === 0) return html;

    const [products, categories, brands, blogPosts] = await Promise.all([
        ids.size > 0 ? getProducts(accessToken, storeHash, [...ids]) : Promise.resolve([]),
        categoryIds.size > 0 ? getCategories(accessToken, storeHash, [...categoryIds]) : Promise.resolve([]),
        brandIds.size > 0 ? getBrands(accessToken, storeHash, [...brandIds]) : Promise.resolve([]),
        blogPostIds.size > 0 ? getBlogPosts(accessToken, storeHash, [...blogPostIds]) : Promise.resolve([]),
    ]);
    const byId = new Map(products.map((product) => [product.id, product]));
    const categoriesById = new Map(categories.map((category) => [category.id, category]));
    const brandsById = new Map(brands.map((brand) => [brand.id, brand]));
    const blogPostsById = new Map(blogPosts.map((post) => [post.id, post]));

    document.querySelectorAll('.ap-product-card[data-ap-product-id]').forEach((node: Element) => {
        const id = Number.parseInt(node.getAttribute('data-ap-product-id') ?? '', 10);
        const product = byId.get(id);
        if (product) node.outerHTML = renderProductCard(product);
    });

    document.querySelectorAll('.ap-product-grid[data-ap-product-ids]').forEach((node: Element) => {
        const productsForGrid = parseProductIds(node.getAttribute('data-ap-product-ids'))
            .map((id) => byId.get(id))
            .filter((product): product is BCProductDetail => Boolean(product));
        if (productsForGrid.length === 0) return;

        const heading = escapeHtml(node.getAttribute('data-ap-heading') || 'Featured Products');
        node.innerHTML = `
  <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:32px">
    <h2 style="margin:0;font-size:1.5rem;font-weight:700">${heading}</h2>
  </div>
  <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:20px">
    ${productsForGrid.map(renderProductCard).join('')}
  </div>`.trim();
    });

    document.querySelectorAll('.ap-category-tiles[data-ap-category-ids]').forEach((node: Element) => {
        const categoriesForTiles = parseProductIds(node.getAttribute('data-ap-category-ids'))
            .map((id) => categoriesById.get(id))
            .filter((category): category is BCCategoryDetail => Boolean(category));
        if (categoriesForTiles.length === 0) return;

        const heading = escapeHtml(node.getAttribute('data-ap-heading') || 'Shop by Category');
        node.innerHTML = `
  <h2 style="text-align:center;font-size:1.5rem;font-weight:700;margin:0 0 32px">${heading}</h2>
  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:16px">
    ${categoriesForTiles.map(renderCategoryTile).join('')}
  </div>`.trim();
    });

    document.querySelectorAll('.ap-brand-strip[data-ap-brand-ids]').forEach((node: Element) => {
        const brandsForStrip = parseProductIds(node.getAttribute('data-ap-brand-ids'))
            .map((id) => brandsById.get(id))
            .filter((brand): brand is BCBrandDetail => Boolean(brand));
        if (brandsForStrip.length === 0) return;

        node.innerHTML = `
  <p style="text-align:center;font-size:0.8125rem;color:#94a3b8;text-transform:uppercase;letter-spacing:0.1em;margin:0 0 20px">Trusted brands we carry</p>
  <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:32px">
    ${brandsForStrip.map(renderBrandLogo).join('')}
  </div>`.trim();
    });

    // Blog posts block — replace placeholder cards with real post data baked at publish time.
    document.querySelectorAll('.ap-blog-posts[data-ap-blog-post-ids]').forEach((node: Element) => {
        const postsForBlock = parseProductIds(node.getAttribute('data-ap-blog-post-ids'))
            .map((id) => blogPostsById.get(id))
            .filter((post): post is BCBlogPost => Boolean(post));
        if (postsForBlock.length === 0) return;

        const heading = escapeHtml(node.getAttribute('data-ap-heading') || 'From the Blog');
        const cols = node.getAttribute('data-ap-columns') === '2' ? 'repeat(2, 1fr)' : 'repeat(3, 1fr)';

        node.innerHTML = `
  <div class="ap-blog-posts__header" style="display:flex;align-items:center;justify-content:space-between;margin-bottom:32px">
    <h2 class="ap-blog-posts__heading" style="margin:0;font-size:1.5rem;font-weight:700">${heading}</h2>
    <a href="/blog" class="ap-blog-posts__view-all" style="font-weight:600;text-decoration:none;font-size:0.875rem">View all posts →</a>
  </div>
  <div class="ap-blog-posts__grid" style="display:grid;grid-template-columns:${cols};gap:24px">
    ${postsForBlock.map(renderBlogPostCard).join('')}
  </div>`.trim();
    });

    // Category Showcase — single focused category block with full-width image overlay.
    document.querySelectorAll('.ap-category-showcase[data-ap-category-id]').forEach((node: Element) => {
        const id = Number.parseInt(node.getAttribute('data-ap-category-id') ?? '', 10);
        const cat = categoriesById.get(id);
        if (!cat) return;
        const ctaLabel = node.getAttribute('data-ap-cta-label') ?? 'Shop now';
        node.innerHTML = renderCategoryShowcase(cat, ctaLabel);
        // Ensure the wrapper keeps position:relative so the overlay positions correctly.
        (node as HTMLElement).style.position = 'relative';
    });

    // Featured Products (sort-driven) — fetch products by sort order at publish time.
    // These run sequentially because each block may use a different sort/limit combination.
    for (const node of featuredNodes) {
        const sort = (node.getAttribute('data-ap-sort') ?? 'newest') as FeaturedProductSort;
        const limit = Number.parseInt(node.getAttribute('data-ap-limit') ?? '4', 10);
        const heading = escapeHtml(node.getAttribute('data-ap-heading') || 'Featured Products');

        const fetched = await getProductsSorted(accessToken, storeHash, sort, limit);
        if (fetched.length === 0) continue;
        node.innerHTML = renderFeaturedProductsGrid(fetched, heading);
    }

    return document.body.innerHTML;
}
