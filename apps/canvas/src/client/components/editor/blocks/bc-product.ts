/**
 * @module client/blocks/bc-product
 * BigCommerce-specific blocks gated to Growth+ plan tier.
 *
 * Product data (price, image, name) is fetched from the BC catalog at
 * publish time and baked into static HTML. It does NOT update automatically
 * when the merchant changes prices in BC — the editor shows a "Last synced"
 * date and provides a "Refresh product data" toolbar action.
 *
 * All blocks use CSS class rules rather than inline styles, so the placeholder
 * UI in the editor is consistent and editable via the style manager.
 *
 * Category: 'Products' — gated in BlockPanel.tsx to Growth+ tier. Blog Posts block uses 'Blog Posts' category (all tiers).
 */
import type { Editor } from 'grapesjs';
import {
    THUMB_PRODUCT_CARD, THUMB_PRODUCT_GRID, THUMB_CATEGORY_TILES,
    THUMB_BRAND_STRIP, THUMB_PRODUCT_BADGES, THUMB_BLOG_POSTS,
    THUMB_CATEGORY_SHOWCASE, THUMB_FEATURED_PRODUCTS,
} from './thumbnails';

type CanvasCatalogTrait = {
    type: 'catalog-picker';
    name: string;
    label: string;
    placeholder: string;
    catalogKind: 'brand' | 'category' | 'product';
    multiple?: boolean;
};

/** Creates a Canvas-only trait definition while satisfying GrapesJS's narrower TS surface. */
function catalogTrait(trait: CanvasCatalogTrait) {
    return trait as unknown as Partial<{
        type: string;
        name: string;
        label: string;
        placeholder: string;
    }>;
}

export function registerBcProductBlocks(editor: Editor) {
    const bm = editor.Blocks;
    const cm = editor.Components;

    cm.addType('ap-product-card', {
        isComponent: (el) => el.tagName === 'DIV' && el.classList.contains('ap-product-card'),
        model: {
            defaults: {
                traits: [
                    catalogTrait({
                        type: 'catalog-picker',
                        name: 'data-ap-product-id',
                        label: 'Product',
                        placeholder: 'Choose product',
                        catalogKind: 'product',
                    }),
                ],
            },
        },
    });

    cm.addType('ap-product-grid', {
        isComponent: (el) => el.tagName === 'SECTION' && el.classList.contains('ap-product-grid'),
        model: {
            defaults: {
                traits: [
                    catalogTrait({
                        type: 'catalog-picker',
                        name: 'data-ap-product-ids',
                        label: 'Products',
                        placeholder: 'Choose products',
                        catalogKind: 'product',
                        multiple: true,
                    }),
                    {
                        type: 'text',
                        name: 'data-ap-heading',
                        label: 'Heading',
                        placeholder: 'Featured Products',
                    },
                ],
            },
        },
    });

    cm.addType('ap-category-tiles', {
        isComponent: (el) => el.tagName === 'SECTION' && el.classList.contains('ap-category-tiles'),
        model: {
            defaults: {
                traits: [
                    catalogTrait({
                        type: 'catalog-picker',
                        name: 'data-ap-category-ids',
                        label: 'Categories',
                        placeholder: 'Choose categories',
                        catalogKind: 'category',
                        multiple: true,
                    }),
                    {
                        type: 'text',
                        name: 'data-ap-heading',
                        label: 'Heading',
                        placeholder: 'Shop by Category',
                    },
                ],
            },
        },
    });

    cm.addType('ap-brand-strip', {
        isComponent: (el) => el.tagName === 'DIV' && el.classList.contains('ap-brand-strip'),
        model: {
            defaults: {
                traits: [
                    catalogTrait({
                        type: 'catalog-picker',
                        name: 'data-ap-brand-ids',
                        label: 'Brands',
                        placeholder: 'Choose brands',
                        catalogKind: 'brand',
                        multiple: true,
                    }),
                ],
            },
        },
    });

    // ── Product Card ──────────────────────────────────────────────────────────
    bm.add('product-card', {
        label: 'Product Card',
        category: 'Products',
        media: THUMB_PRODUCT_CARD,
        content: {
            html: `
<div class="ap-product-card" data-ap-product data-ap-product-id="">
  <a class="ap-product-card__img-link" href="#">
    <img class="ap-product-card__img" src="https://placehold.co/300x300/f1f5f9/94a3b8?text=Product+Image" alt="Product name"/>
  </a>
  <div class="ap-product-card__body">
    <p class="ap-product-card__category">Category name</p>
    <h3 class="ap-product-card__name">
      <a href="#">Product Name Here</a>
    </h3>
    <div class="ap-product-card__footer">
      <span class="ap-product-card__price">$99.00</span>
      <a href="#" class="ap-product-card__add">Add to cart</a>
    </div>
  </div>
</div>`,
            css: `
.ap-product-card {
  max-width: 300px;
  border: 1px solid #e2e8f0;
  border-radius: var(--ap-radius, 12px);
  overflow: hidden;
  font-family: inherit;
}
.ap-product-card__img-link { display: block; }
.ap-product-card__img { width: 100%; height: 240px; object-fit: cover; display: block; }
.ap-product-card__body { padding: 16px; }
.ap-product-card__category {
  margin: 0 0 4px;
  font-size: 0.75rem;
  color: #94a3b8;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
.ap-product-card__name { margin: 0 0 8px; font-size: 1rem; font-weight: 600; line-height: 1.4; }
.ap-product-card__name a { color: #1e293b; text-decoration: none; }
.ap-product-card__footer { display: flex; align-items: center; justify-content: space-between; }
.ap-product-card__price { font-size: 1.125rem; font-weight: 700; color: #1e293b; }
.ap-product-card__add {
  background: var(--ap-color-primary, #6366f1);
  color: #fff;
  padding: 8px 16px;
  border-radius: var(--ap-radius, 6px);
  text-decoration: none;
  font-size: 0.8125rem;
  font-weight: 600;
}`,
        },
    });

    // ── Product Grid ──────────────────────────────────────────────────────────
    bm.add('product-grid', {
        label: 'Product Grid',
        category: 'Products',
        media: THUMB_PRODUCT_GRID,
        content: {
            html: `
<section class="ap-product-grid" data-ap-product-grid data-ap-product-ids="" data-ap-heading="Featured Products">
  <div class="ap-product-grid__header">
    <h2 class="ap-product-grid__heading">Featured Products</h2>
    <a href="#" class="ap-product-grid__view-all">View all →</a>
  </div>
  <div class="ap-product-grid__items">
    ${[1, 2, 3, 4].map((i) => `
    <div class="ap-product-grid__item">
      <img class="ap-product-grid__img" src="https://placehold.co/300x300/f1f5f9/94a3b8?text=Product+${i}" alt="Product ${i}"/>
      <div class="ap-product-grid__meta">
        <p class="ap-product-grid__name">Product Name ${i}</p>
        <p class="ap-product-grid__price">$49.00</p>
      </div>
    </div>`).join('')}
  </div>
</section>`,
            css: `
.ap-product-grid { padding: 48px 24px; max-width: var(--ap-content-width, 1100px); margin: 0 auto; }
.ap-product-grid__header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 32px; }
.ap-product-grid__heading { margin: 0; font-size: 1.5rem; font-weight: 700; }
.ap-product-grid__view-all { color: var(--ap-color-primary, #6366f1); font-weight: 600; text-decoration: none; font-size: 0.875rem; }
.ap-product-grid__items { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 20px; }
.ap-product-grid__item { border: 1px solid #e2e8f0; border-radius: var(--ap-radius, 10px); overflow: hidden; }
.ap-product-grid__img { width: 100%; height: 200px; object-fit: cover; display: block; }
.ap-product-grid__meta { padding: 12px; }
.ap-product-grid__name { margin: 0 0 4px; font-size: 0.8125rem; font-weight: 600; color: #1e293b; }
.ap-product-grid__price { margin: 0; font-size: 0.875rem; font-weight: 700; color: var(--ap-color-primary, #6366f1); }`,
        },
    });

    // ── Category Tiles ────────────────────────────────────────────────────────
    bm.add('category-tiles', {
        label: 'Category Tiles',
        category: 'Products',
        media: THUMB_CATEGORY_TILES,
        content: {
            html: `
<section class="ap-category-tiles" data-ap-category-ids="" data-ap-heading="Shop by Category">
  <h2 class="ap-category-tiles__heading">Shop by Category</h2>
  <div class="ap-category-tiles__grid">
    ${['Women', 'Men', 'Kids', 'Sale'].map((name) => `
    <a href="#" class="ap-category-tile">
      <img class="ap-category-tile__img" src="https://placehold.co/300x300/e2e8f0/94a3b8?text=${name}" alt="${name}"/>
      <div class="ap-category-tile__overlay">
        <span class="ap-category-tile__name">${name}</span>
      </div>
    </a>`).join('')}
  </div>
</section>`,
            css: `
.ap-category-tiles { padding: 48px 24px; max-width: var(--ap-content-width, 1000px); margin: 0 auto; }
.ap-category-tiles__heading { text-align: center; font-size: 1.5rem; font-weight: 700; margin: 0 0 32px; }
.ap-category-tiles__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px; }
.ap-category-tile { display: block; position: relative; border-radius: var(--ap-radius, 12px); overflow: hidden; text-decoration: none; aspect-ratio: 1; }
.ap-category-tile__img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ap-category-tile__overlay {
  position: absolute;
  inset: 0;
  background: linear-gradient(to top, rgba(0,0,0,.6), transparent);
  display: flex;
  align-items: flex-end;
  padding: 16px;
}
.ap-category-tile__name { color: #fff; font-weight: 700; font-size: 1rem; }`,
        },
    });

    // ── Brand Logo Strip ──────────────────────────────────────────────────────
    bm.add('brand-logo-strip', {
        label: 'Brand Logo Strip',
        category: 'Products',
        media: THUMB_BRAND_STRIP,
        content: {
            html: `
<div class="ap-brand-strip" data-ap-brand-ids="">
  <p class="ap-brand-strip__label">Trusted brands we carry</p>
  <div class="ap-brand-strip__logos">
    ${[1, 2, 3, 4, 5].map((i) => `
    <img class="ap-brand-strip__logo" src="https://placehold.co/120x40/f8fafc/cbd5e1?text=Brand+${i}" alt="Brand ${i}"/>`).join('')}
  </div>
</div>`,
            css: `
.ap-brand-strip { padding: 32px 24px; border-top: 1px solid #f1f5f9; border-bottom: 1px solid #f1f5f9; }
.ap-brand-strip__label {
  text-align: center;
  font-size: 0.8125rem;
  color: #94a3b8;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  margin: 0 0 20px;
}
.ap-brand-strip__logos { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 32px; }
.ap-brand-strip__logo { height: 36px; width: auto; object-fit: contain; filter: grayscale(1); opacity: 0.6; transition: opacity .2s; }
.ap-brand-strip__logo:hover { opacity: 1; }`,
        },
    });

    // ── Category Showcase ─────────────────────────────────────────────────────
    // Single focused category block — full-width image with an overlay, description,
    // and CTA. Uses singular data-ap-category-id (not the multi-select tiles variant).
    cm.addType('ap-category-showcase', {
        isComponent: (el) => el.tagName === 'SECTION' && el.classList.contains('ap-category-showcase'),
        model: {
            defaults: {
                traits: [
                    catalogTrait({
                        type: 'catalog-picker',
                        name: 'data-ap-category-id',
                        label: 'Category',
                        placeholder: 'Choose category',
                        catalogKind: 'category',
                        multiple: false,
                    }),
                    {
                        type: 'text',
                        name: 'data-ap-cta-label',
                        label: 'Button label',
                        placeholder: 'Shop now',
                    },
                ],
            },
        },
    });

    bm.add('category-showcase', {
        label: 'Category Showcase',
        category: 'Products',
        media: THUMB_CATEGORY_SHOWCASE,
        content: {
            html: `
<section class="ap-category-showcase" data-ap-category-id="" data-ap-cta-label="Shop now">
  <div class="ap-category-showcase__inner">
    <img class="ap-category-showcase__img" src="https://placehold.co/1200x500/e2e8f0/94a3b8?text=Category+Image" alt="Category"/>
    <div class="ap-category-showcase__overlay">
      <p class="ap-category-showcase__label">Shop the collection</p>
      <h2 class="ap-category-showcase__name">Category Name</h2>
      <p class="ap-category-showcase__desc">Discover our curated selection of products in this category.</p>
      <a href="#" class="ap-category-showcase__cta">Shop now →</a>
    </div>
  </div>
</section>`,
            css: `
.ap-category-showcase { padding: 0; overflow: hidden; }
.ap-category-showcase__inner { position: relative; }
.ap-category-showcase__img { width: 100%; height: 480px; object-fit: cover; display: block; }
.ap-category-showcase__overlay {
  position: absolute;
  inset: 0;
  background: linear-gradient(to right, rgba(0,0,0,.65) 40%, rgba(0,0,0,.1));
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 48px;
  max-width: 600px;
}
.ap-category-showcase__label {
  margin: 0 0 8px;
  font-size: 0.8125rem;
  font-weight: 600;
  color: rgba(255,255,255,.7);
  text-transform: uppercase;
  letter-spacing: 0.1em;
}
.ap-category-showcase__name {
  margin: 0 0 12px;
  font-size: 2.25rem;
  font-weight: 800;
  color: #fff;
  line-height: 1.15;
}
.ap-category-showcase__desc {
  margin: 0 0 24px;
  font-size: 1rem;
  color: rgba(255,255,255,.85);
  line-height: 1.6;
}
.ap-category-showcase__cta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: var(--ap-color-primary, #6366f1);
  color: #fff;
  padding: 12px 24px;
  border-radius: var(--ap-radius, 8px);
  text-decoration: none;
  font-weight: 700;
  font-size: 0.9375rem;
  width: fit-content;
}`,
        },
    });

    // ── Featured Products (Sort-Driven) ───────────────────────────────────────
    // Auto-fetches products from BC catalog at publish time using a sort order
    // and limit — no manual product selection required. The server resolves
    // the sort params via getProductsSorted() in publish-transforms.ts.
    cm.addType('ap-featured-products', {
        isComponent: (el) => el.tagName === 'SECTION' && el.classList.contains('ap-featured-products'),
        model: {
            defaults: {
                traits: [
                    {
                        type: 'select',
                        name: 'data-ap-sort',
                        label: 'Sort by',
                        options: [
                            { id: 'newest', label: 'Newest' },
                            { id: 'best_selling', label: 'Best Selling' },
                            { id: 'top_rated', label: 'Top Rated' },
                            { id: 'price_asc', label: 'Price: Low to High' },
                        ],
                        default: 'newest',
                    },
                    {
                        type: 'select',
                        name: 'data-ap-limit',
                        label: 'Number of products',
                        options: [
                            { id: '4', label: '4 products' },
                            { id: '8', label: '8 products' },
                            { id: '12', label: '12 products' },
                        ],
                        default: '4',
                    },
                    {
                        type: 'text',
                        name: 'data-ap-heading',
                        label: 'Section heading',
                        placeholder: 'Featured Products',
                    },
                ],
            },
        },
    });

    bm.add('featured-products-sorted', {
        label: 'Featured Products',
        category: 'Products',
        media: THUMB_FEATURED_PRODUCTS,
        content: {
            html: `
<section class="ap-featured-products" data-ap-featured-products data-ap-sort="newest" data-ap-limit="4" data-ap-heading="Featured Products">
  <div class="ap-featured-products__header">
    <h2 class="ap-featured-products__heading">Featured Products</h2>
    <span class="ap-featured-products__sort-badge">Newest</span>
  </div>
  <div class="ap-featured-products__items">
    ${[1, 2, 3, 4].map((i) => `
    <div class="ap-featured-products__item">
      <img class="ap-featured-products__img" src="https://placehold.co/300x300/f1f5f9/94a3b8?text=Product+${i}" alt="Product ${i}"/>
      <div class="ap-featured-products__meta">
        <p class="ap-featured-products__name">Product Name ${i}</p>
        <p class="ap-featured-products__price">$49.00</p>
      </div>
    </div>`).join('')}
  </div>
</section>`,
            css: `
.ap-featured-products { padding: 48px 24px; max-width: var(--ap-content-width, 1100px); margin: 0 auto; }
.ap-featured-products__header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 32px; }
.ap-featured-products__heading { margin: 0; font-size: 1.5rem; font-weight: 700; }
.ap-featured-products__sort-badge {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--ap-color-primary, #6366f1);
  background: rgba(99, 102, 241, 0.1);
  padding: 4px 10px;
  border-radius: 999px;
}
.ap-featured-products__items { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 20px; }
.ap-featured-products__item { border: 1px solid #e2e8f0; border-radius: var(--ap-radius, 10px); overflow: hidden; }
.ap-featured-products__img { width: 100%; height: 200px; object-fit: cover; display: block; }
.ap-featured-products__meta { padding: 12px; }
.ap-featured-products__name { margin: 0 0 4px; font-size: 0.8125rem; font-weight: 600; color: #1e293b; }
.ap-featured-products__price { margin: 0; font-size: 0.875rem; font-weight: 700; color: var(--ap-color-primary, #6366f1); }`,
        },
    });

    // ── Blog Posts ────────────────────────────────────────────────────────────
    // Registered as a typed component so merchants can select specific posts via
    // the catalog-picker trait. Post data (title, excerpt, image, date, URL) is
    // fetched at publish time and baked into static HTML — no runtime dependency.
    cm.addType('ap-blog-posts', {
        isComponent: (el) => el.tagName === 'SECTION' && el.classList.contains('ap-blog-posts'),
        model: {
            defaults: {
                traits: [
                    catalogTrait({
                        type: 'catalog-picker',
                        name: 'data-ap-blog-post-ids',
                        label: 'Blog posts',
                        placeholder: 'Choose posts to feature',
                        catalogKind: 'blog-post' as 'product', // cast — catalog picker handles this via route
                        multiple: true,
                    }),
                    {
                        type: 'text',
                        name: 'data-ap-heading',
                        label: 'Section heading',
                        placeholder: 'From the Blog',
                    },
                    {
                        type: 'select',
                        name: 'data-ap-columns',
                        label: 'Columns',
                        options: [
                            { id: '2', label: '2 columns' },
                            { id: '3', label: '3 columns' },
                        ],
                        default: '3',
                    },
                ],
            },
        },
    });

    bm.add('blog-posts', {
        label: 'Blog Posts',
        category: 'Blog Posts',
        media: THUMB_BLOG_POSTS,
        content: {
            html: `
<section class="ap-blog-posts" data-ap-blog-post-ids="" data-ap-heading="From the Blog" data-ap-columns="3">
  <div class="ap-blog-posts__header">
    <h2 class="ap-blog-posts__heading">From the Blog</h2>
    <a href="/blog" class="ap-blog-posts__view-all">View all posts →</a>
  </div>
  <div class="ap-blog-posts__grid">
    ${[1, 2, 3].map((i) => `
    <article class="ap-blog-post">
      <a class="ap-blog-post__img-link" href="#">
        <img class="ap-blog-post__img" src="https://placehold.co/400x250/f1f5f9/94a3b8?text=Post+${i}" alt="Blog post ${i}"/>
      </a>
      <div class="ap-blog-post__body">
        <time class="ap-blog-post__date">Jan ${i * 5}, 2025</time>
        <h3 class="ap-blog-post__title"><a href="#">Blog Post Title ${i}</a></h3>
        <p class="ap-blog-post__excerpt">A short excerpt that gives readers a taste of what this post is about.</p>
        <a class="ap-blog-post__read-more" href="#">Read more →</a>
      </div>
    </article>`).join('')}
  </div>
</section>`,
            css: `
.ap-blog-posts { padding: 48px 24px; max-width: var(--ap-content-width, 1100px); margin: 0 auto; }
.ap-blog-posts__header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 32px; }
.ap-blog-posts__heading { margin: 0; font-size: 1.5rem; font-weight: 700; }
.ap-blog-posts__view-all { color: var(--ap-color-primary, #6366f1); font-weight: 600; text-decoration: none; font-size: 0.875rem; }
.ap-blog-posts__grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; }
.ap-blog-post { border: 1px solid #e2e8f0; border-radius: var(--ap-radius, 12px); overflow: hidden; }
.ap-blog-post__img-link { display: block; }
.ap-blog-post__img { width: 100%; height: 200px; object-fit: cover; display: block; }
.ap-blog-post__body { padding: 16px; }
.ap-blog-post__date { display: block; font-size: 0.75rem; color: #94a3b8; margin-bottom: 8px; }
.ap-blog-post__title { margin: 0 0 8px; font-size: 1rem; font-weight: 600; line-height: 1.4; }
.ap-blog-post__title a { color: #1e293b; text-decoration: none; }
.ap-blog-post__excerpt { margin: 0 0 12px; color: #64748b; font-size: 0.875rem; line-height: 1.6; }
.ap-blog-post__read-more { color: var(--ap-color-primary, #6366f1); font-size: 0.875rem; font-weight: 600; text-decoration: none; }`,
        },
    });

    // ── Product Badges ────────────────────────────────────────────────────────
    bm.add('product-badges', {
        label: 'Product Badges',
        category: 'Products',
        media: THUMB_PRODUCT_BADGES,
        content: {
            html: `
<div class="ap-badges">
  <span class="ap-badge ap-badge--sale">SALE</span>
  <span class="ap-badge ap-badge--new">NEW</span>
  <span class="ap-badge ap-badge--low-stock">LOW STOCK</span>
  <span class="ap-badge ap-badge--bestseller">BESTSELLER</span>
</div>`,
            css: `
.ap-badges { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px; }
.ap-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 700;
  color: #fff;
}
.ap-badge--sale { background: #dc2626; }
.ap-badge--new { background: #16a34a; }
.ap-badge--low-stock { background: #d97706; }
.ap-badge--bestseller { background: var(--ap-color-primary, #6366f1); }`,
        },
    });
}
