/**
 * @module services/bigcommerce
 * Thin wrappers over the BigCommerce v3 Content Pages API and Catalog API
 * used exclusively by Canvas.
 *
 * Design rules:
 * - All functions accept `accessToken` + `storeHash` as the first two args so
 *   route handlers can pass session values directly without importing auth internals.
 * - Response types are narrowed to only the fields Canvas actually uses.
 * - Catalog list calls use `limit=250` since Canvas renders everything client-side
 *   with no server-side pagination for now.
 * - The BC v3 Content Pages API is used for all page CRUD. The page `body` field
 *   is where the Canvas marker + compiled HTML lives.
 */
import { bigcommerceClient } from '../auth';

type BCListResponse<T> = { data: T[]; meta?: unknown };
type BCItemResponse<T> = { data: T };

// ── Channels ─────────────────────────────────────────────────────────────────

export interface BCChannel {
    id: number;
    name: string;
    platform: string;
    type: string;
    status: string;
    is_listable_from_ui: boolean;
    date_created: string;
}

/**
 * Returns the active storefront channels for the store.
 * Canvas uses this to populate the channel picker on first load.
 * Capped at 250 — well above the practical limit for any single merchant.
 */
export async function listChannels(
    accessToken: string,
    storeHash: string,
): Promise<BCChannel[]> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const res = await bc.get('/channels?available=true&limit=250') as BCListResponse<BCChannel>;
    return res.data;
}

// ── Content Pages ─────────────────────────────────────────────────────────────

/** Minimal page shape returned by the BC v3 Content Pages list endpoint. */
export interface BCPage {
    id: number;
    name: string;
    url: string;
    type: string;
    is_visible: boolean;
    channel_id: number;
}

/** Full page shape including the `body` field — only available from GET /content/pages/:id. */
export interface BCPageDetail extends BCPage {
    body: string;
    meta_title: string;
    meta_description: string;
    search_keywords: string;
}

/**
 * Lists content pages for a channel. Canvas only edits `type: 'page'` pages,
 * but returns all types so the UI can show the full list and filter client-side.
 */
export async function listPages(
    accessToken: string,
    storeHash: string,
    channelId: number,
): Promise<BCPage[]> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const res = await bc.get(
        `/content/pages?channel_id=${channelId}&limit=250`,
    ) as BCListResponse<BCPage>;
    return res.data;
}

/**
 * Fetches the full page detail including the `body` field.
 * Used by the load flow to extract and verify the Canvas marker.
 *
 * BC returns 404 when a page doesn't exist or belongs to a different channel —
 * callers should handle accordingly.
 */
export async function getPage(
    accessToken: string,
    storeHash: string,
    pageId: number,
    channelId: number,
): Promise<BCPageDetail> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const res = await bc.get(
        `/content/pages/${pageId}?channel_id=${channelId}`,
    ) as BCItemResponse<BCPageDetail>;
    return res.data;
}

/** Input fields for creating a new content page via BC v3. */
export interface CreatePageInput {
    name: string;
    type: 'page';
    channel_id: number;
    body?: string;
    is_visible?: boolean;
    meta_title?: string;
    meta_description?: string;
    search_keywords?: string;
}

/**
 * Creates a new content page in BigCommerce.
 * Used when a merchant starts editing a brand-new page from within Canvas.
 */
export async function createPage(
    accessToken: string,
    storeHash: string,
    input: CreatePageInput,
): Promise<BCPage> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const res = await bc.post('/content/pages', input) as BCItemResponse<BCPage>;
    return res.data;
}

/** Fields the merchant can update via the Page Options panel in Canvas. */
export interface PageOptionsInput {
    name?: string;
    is_visible?: boolean;
    /** `page` = theme-styled; `raw` = served without storefront theme wrapper. */
    type?: 'page' | 'raw';
    meta_title?: string;
    meta_description?: string;
    search_keywords?: string;
    /** URL slug — only the path segment, e.g. "/about". BC validates uniqueness. */
    url?: string;
}

/**
 * Updates page metadata fields (title, visibility, type, meta, URL) without
 * touching the page body or the Canvas marker. Safe to call independently of
 * the save/publish flow — the marker checksum is unaffected because `body` is
 * not included in this call.
 */
export async function updatePageOptions(
    accessToken: string,
    storeHash: string,
    pageId: number,
    channelId: number,
    options: PageOptionsInput,
): Promise<BCPageDetail> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const res = await (bc as unknown as { put: (path: string, body: unknown) => Promise<unknown> }).put(
        `/content/pages/${pageId}?channel_id=${channelId}`,
        { ...options, channel_id: channelId },
    ) as BCItemResponse<BCPageDetail>;
    return res.data;
}

/**
 * Updates the body (and optionally other fields) of an existing content page.
 * This is the publish step — Canvas writes the marker + compiled HTML here.
 *
 * The BC v3 PUT endpoint requires `type` to be present; all other fields are
 * optional patches — BC preserves any field not included in the payload.
 */
export async function updatePageBody(
    accessToken: string,
    storeHash: string,
    pageId: number,
    body: string,
    channelId: number,
): Promise<void> {
    const bc = bigcommerceClient(accessToken, storeHash);
    // BC content pages are channel-scoped. Keep the channel in the URL, matching
    // reads, so publish updates the same page variant the editor reloads.
    await (bc as unknown as { put: (path: string, body: unknown) => Promise<unknown> }).put(
        `/content/pages/${pageId}?channel_id=${channelId}`,
        { type: 'page', channel_id: channelId, body },
    );
}

// ── Catalog ───────────────────────────────────────────────────────────────────

/** Minimal entity shape used by Canvas block pickers (product, category, brand). */
export interface BCEntity {
    id: number;
    name: string;
}

export interface BCCategoryDetail extends BCEntity {
    custom_url?: { url: string; is_customized: boolean };
}

export interface BCBrandDetail extends BCEntity {
    custom_url?: { url: string; is_customized: boolean };
    image_url?: string;
}

/** Full product shape for the Canvas block data at publish time. */
export interface BCProductDetail {
    id: number;
    name: string;
    price: number;
    sale_price: number | null;
    calculated_price: number;
    availability: string;
    images: Array<{ id: number; url_standard: string; is_thumbnail: boolean }>;
    custom_url: { url: string; is_customized: boolean };
}

/**
 * Lists visible categories for the block picker.
 * Categories are not channel-scoped in BC v3 catalog — the list is store-wide.
 */
export async function listCategories(
    accessToken: string,
    storeHash: string,
): Promise<BCEntity[]> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const res = await bc.get(
        '/catalog/categories?limit=250&is_visible=true',
    ) as BCListResponse<{ id: number; name: string }>;
    return res.data.map(({ id, name }) => ({ id, name }));
}

/**
 * Lists available products for the block picker.
 * Uses `include_fields` to keep the payload narrow — the full product detail
 * is fetched separately via `getProducts` at publish time.
 */
export async function listProducts(
    accessToken: string,
    storeHash: string,
    keyword?: string,
): Promise<BCEntity[]> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const qs = new URLSearchParams({
        limit: '250',
        include_fields: 'id,name',
        availability: 'available',
    });
    if (keyword) qs.set('keyword', keyword);
    const res = await bc.get(
        `/catalog/products?${qs.toString()}`,
    ) as BCListResponse<{ id: number; name: string }>;
    return res.data.map(({ id, name }) => ({ id, name }));
}

/**
 * Fetches full product details for one or more products at publish time.
 * Product data (price, image, name) is baked into published HTML — it is static
 * at publish time and does not update when the merchant changes prices in BC.
 *
 * Uses parallel requests capped at 10 concurrent to avoid BC rate limits.
 */
export async function getProducts(
    accessToken: string,
    storeHash: string,
    productIds: number[],
): Promise<BCProductDetail[]> {
    const bc = bigcommerceClient(accessToken, storeHash);

    const CONCURRENCY = 10;
    const results: BCProductDetail[] = [];

    for (let i = 0; i < productIds.length; i += CONCURRENCY) {
        const batch = productIds.slice(i, i + CONCURRENCY);
        const fetched = await Promise.all(
            batch.map(async (id) => {
                const res = await bc.get(
                    `/catalog/products/${id}?include=images`,
                ) as BCItemResponse<BCProductDetail>;
                return res.data;
            }),
        );
        results.push(...fetched);
    }

    return results;
}

/** Minimal blog post shape used by the Canvas blog posts block picker. */
export interface BCBlogPost {
    id: number;
    title: string;
    url: string;
    published_date: string;
    thumbnail_path: string;
    summary: string;
    author: string;
    is_published: boolean;
}

/**
 * Lists published blog posts for the blog posts block picker.
 * Uses BC v2 blog posts endpoint — no v3 equivalent exists.
 * Returns up to 250 posts, oldest first, filtered to published-only.
 */
export async function listBlogPosts(
    accessToken: string,
    storeHash: string,
): Promise<BCBlogPost[]> {
    const bc = bigcommerceClient(accessToken, storeHash);
    // BC v2 blog posts API returns an array directly, not a { data: [] } envelope.
    const posts = await bc.get('/blog/posts?limit=250&is_published=true') as BCBlogPost[];
    return Array.isArray(posts) ? posts : [];
}

/**
 * Fetches full blog post details for specific post IDs.
 * Used at publish time to bake post data into static HTML.
 */
export async function getBlogPosts(
    accessToken: string,
    storeHash: string,
    postIds: number[],
): Promise<BCBlogPost[]> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const results = await Promise.all(
        postIds.map(async (id) => {
            try {
                const post = await bc.get(`/blog/posts/${id}`) as BCBlogPost;
                return post;
            } catch {
                return null;
            }
        }),
    );
    return results.filter((p): p is BCBlogPost => p !== null && p.is_published);
}

/**
 * Lists brands for the block picker.
 * Brands are store-wide (not channel-scoped).
 */
export async function listBrands(
    accessToken: string,
    storeHash: string,
): Promise<BCEntity[]> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const res = await bc.get(
        '/catalog/brands?limit=250',
    ) as BCListResponse<{ id: number; name: string }>;
    return res.data.map(({ id, name }) => ({ id, name }));
}

/** Fetches full category details for publish-time category tile rendering. */
export async function getCategories(
    accessToken: string,
    storeHash: string,
    categoryIds: number[],
): Promise<BCCategoryDetail[]> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const CONCURRENCY = 10;
    const results: BCCategoryDetail[] = [];

    for (let i = 0; i < categoryIds.length; i += CONCURRENCY) {
        const batch = categoryIds.slice(i, i + CONCURRENCY);
        const fetched = await Promise.all(
            batch.map(async (id) => {
                const res = await bc.get(`/catalog/categories/${id}`) as BCItemResponse<BCCategoryDetail>;
                return res.data;
            }),
        );
        results.push(...fetched);
    }

    return results;
}

/** Fetches full brand details for publish-time brand strip rendering. */
export async function getBrands(
    accessToken: string,
    storeHash: string,
    brandIds: number[],
): Promise<BCBrandDetail[]> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const CONCURRENCY = 10;
    const results: BCBrandDetail[] = [];

    for (let i = 0; i < brandIds.length; i += CONCURRENCY) {
        const batch = brandIds.slice(i, i + CONCURRENCY);
        const fetched = await Promise.all(
            batch.map(async (id) => {
                const res = await bc.get(`/catalog/brands/${id}`) as BCItemResponse<BCBrandDetail>;
                return res.data;
            }),
        );
        results.push(...fetched);
    }

    return results;
}

/**
 * Fetches products filtered by category ID for the product grid block picker.
 */
export async function listProductsByCategory(
    accessToken: string,
    storeHash: string,
    categoryId: number,
    keyword?: string,
): Promise<BCEntity[]> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const qs = new URLSearchParams({
        limit: '250',
        include_fields: 'id,name',
        availability: 'available',
        'categories:in': String(categoryId),
    });
    if (keyword) qs.set('keyword', keyword);
    const res = await bc.get(
        `/catalog/products?${qs.toString()}`,
    ) as BCListResponse<{ id: number; name: string }>;
    return res.data.map(({ id, name }) => ({ id, name }));
}

/**
 * Fetches products filtered by brand ID for the brand-themed block pickers.
 */
export async function listProductsByBrand(
    accessToken: string,
    storeHash: string,
    brandId: number,
): Promise<BCEntity[]> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const res = await bc.get(
        `/catalog/products?limit=250&include_fields=id,name&availability=available&brand_id=${brandId}`,
    ) as BCListResponse<{ id: number; name: string }>;
    return res.data.map(({ id, name }) => ({ id, name }));
}

/**
 * Sort options for the Featured Products block.
 * Mapped to BC v3 catalog query params in getProductsSorted.
 */
export type FeaturedProductSort = 'newest' | 'best_selling' | 'top_rated' | 'price_asc';

const SORT_PARAMS: Record<FeaturedProductSort, string> = {
    newest:       'sort=date_created&direction=desc',
    best_selling: 'sort=total_sold&direction=desc',
    top_rated:    'sort=review_count&direction=desc',
    price_asc:    'sort=price&direction=asc',
};

/**
 * Fetches products from the BC catalog sorted by the given criteria.
 * Used by the Featured Products block at publish time — instead of resolving
 * explicit IDs, the block bakes whichever products rank highest at publish.
 *
 * Returns full product detail (including images) so the same renderProductCard
 * helper used by the manual Product Grid can render the results directly.
 */
export async function getProductsSorted(
    accessToken: string,
    storeHash: string,
    sort: FeaturedProductSort,
    limit: number,
): Promise<BCProductDetail[]> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const safeLimit = Math.max(1, Math.min(limit, 24));
    const qs = `include=images&availability=available&is_visible=true&${SORT_PARAMS[sort]}&limit=${safeLimit}`;
    const res = await bc.get(`/catalog/products?${qs}`) as BCListResponse<BCProductDetail>;
    return res.data;
}

// ── Store info ────────────────────────────────────────────────────────────────

export interface BCStoreInfo {
    /** Primary storefront domain, e.g. "https://store-abc123.mybigcommerce.com" */
    secure_url: string;
    /** Display name of the store. */
    name: string;
}

/**
 * Fetches basic store metadata from the BC v2 store endpoint.
 * `secure_url` is the canonical HTTPS storefront domain used to build
 * preview links: `${secure_url}${page.url}`.
 *
 * Uses the v2 API — a v3 store info endpoint is not yet available.
 */
export async function getStoreInfo(
    accessToken: string,
    storeHash: string,
): Promise<BCStoreInfo> {
    const bc = bigcommerceClient(accessToken, storeHash, 'v2');
    return bc.get('/store') as Promise<BCStoreInfo>;
}

/**
 * Registers a BC store event webhook for the given scope.
 * Used to subscribe to `store/product/updated` on install so Canvas can
 * automatically flag pages with stale product data.
 *
 * BC allows multiple hooks per scope — callers should check for existing hooks
 * before registering to avoid accumulating duplicates on reinstalls.
 */
export async function registerWebhook(
    accessToken: string,
    storeHash: string,
    scope: string,
    destination: string,
): Promise<{ id: number }> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const res = await bc.post('/hooks', {
        scope,
        destination,
        is_active: true,
        headers: {},
    }) as { data: { id: number } };
    return res.data;
}

/** Minimal webhook shape returned by BigCommerce's v2 hooks endpoint. */
export interface BCWebhook {
    id: number;
    destination: string;
    is_active: boolean;
    scope: string;
}

/** Lists registered webhooks so install/load bootstraps can avoid duplicates. */
export async function listWebhooks(
    accessToken: string,
    storeHash: string,
): Promise<BCWebhook[]> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const res = await bc.get('/hooks') as BCWebhook[] | { data: BCWebhook[] };
    return Array.isArray(res) ? res : res.data;
}

/**
 * Registers a webhook only when the same scope+destination is not already
 * active for the store. BigCommerce can replay load callbacks frequently, so
 * webhook setup must be idempotent.
 */
export async function ensureWebhook(
    accessToken: string,
    storeHash: string,
    scope: string,
    destination: string,
): Promise<{ id: number } | null> {
    const hooks = await listWebhooks(accessToken, storeHash);
    const existing = hooks.find((hook) =>
        hook.scope === scope
        && hook.destination === destination
        && hook.is_active,
    );
    if (existing) return { id: existing.id };
    return registerWebhook(accessToken, storeHash, scope, destination);
}
