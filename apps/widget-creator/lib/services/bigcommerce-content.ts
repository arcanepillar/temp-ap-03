import { bigcommerceClient } from '../auth';

/**
 * Thin wrappers over the BigCommerce content/catalog APIs. Route handlers call these
 * only after `getSession()` has already resolved the store-scoped access token.
 */
// The node-bigcommerce library returns `response.data` for v3 endpoints.
type BCListResponse<T> = { data: T[]; meta?: unknown };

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
 * Loads the storefront channels the merchant can target. The API is capped at 250,
 * which is comfortably above the supported app use case today.
 */
export async function listChannels(
    accessToken: string,
    storeHash: string,
): Promise<BCChannel[]> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const res = await bc.get('/channels?available=true&limit=250') as BCListResponse<BCChannel>;
    return res.data;
}

interface BCRegion {
    name: string;
}

interface BCPage {
    id: number;
    name: string;
    url: string;
    type: string;
    is_visible: boolean;
    channel_id: number;
}

/**
 * Reads the region map for a template file so the UI can understand valid drop targets
 * before it asks for page-specific widget snapshots.
 */
export async function getRegions(
    accessToken: string,
    storeHash: string,
    templateFile: string,
): Promise<BCRegion[]> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const res = await bc.get(
        `/content/regions?template_file=${encodeURIComponent(templateFile)}`,
    ) as BCListResponse<BCRegion>;
    return res.data;
}

/**
 * Lists content pages for a specific channel. Page ids are channel-scoped in practice,
 * so the UI always includes the active channel in the query.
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

// ── Catalog entities ─────────────────────────────────────────────────────────

export interface NormalizedEntity {
    id: number;
    name: string;
}

/**
 * Catalog/entity endpoints return different shapes; these helpers collapse them into
 * the `{ id, name }` shape expected by the client selectors.
 */
export async function listCategories(
    accessToken: string,
    storeHash: string,
): Promise<NormalizedEntity[]> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const res = await bc.get('/catalog/categories?limit=250&is_visible=true') as BCListResponse<{ id: number; name: string }>;
    return res.data.map(({ id, name }) => ({ id, name }));
}

export async function listProducts(
    accessToken: string,
    storeHash: string,
    keyword?: string,
): Promise<NormalizedEntity[]> {
    const bc = bigcommerceClient(accessToken, storeHash);
    // Product searches can get large quickly, so keep the payload narrow and let the
    // command palette provide client-side filtering over the first page.
    const qs = new URLSearchParams({ limit: '250', include_fields: 'id,name', availability: 'available' });
    if (keyword) qs.set('keyword', keyword);
    const res = await bc.get(`/catalog/products?${qs.toString()}`) as BCListResponse<{ id: number; name: string }>;
    return res.data.map(({ id, name }) => ({ id, name }));
}

export async function listBrands(
    accessToken: string,
    storeHash: string,
): Promise<NormalizedEntity[]> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const res = await bc.get('/catalog/brands?limit=250') as BCListResponse<{ id: number; name: string }>;
    return res.data.map(({ id, name }) => ({ id, name }));
}

export async function listBlogPosts(
    accessToken: string,
    storeHash: string,
): Promise<NormalizedEntity[]> {
    // Blog posts still live behind the v2 API, and node-bigcommerce returns a bare
    // array there instead of the usual `{ data }` envelope.
    const bc = bigcommerceClient(accessToken, storeHash, 'v2');
    const res = await bc.get('/blog/posts?limit=250') as Array<{ id: number; title: string }>;
    const posts = Array.isArray(res) ? res : [];
    return posts.map(({ id, title }) => ({ id, name: title }));
}
