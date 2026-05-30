import { bigcommerceClient } from '../auth';
import type {
    PageSnapshot,
    SnapshotParams,
    PublishPayload,
    CreatePageData,
    Region,
} from '../../types';

/**
 * Thin wrappers over the BigCommerce content/catalog APIs. Route handlers call these
 * only after `getSession()` has already resolved the store-scoped access token.
 */
// The node-bigcommerce library returns `response.data` for v3 endpoints.
type BCListResponse<T> = { data: T[]; meta?: unknown };
type BCItemResponse<T> = { data: T };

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
 * Reads the page-widgets snapshot that powers both the read-only preview and the Pro
 * draft editor. The caller is responsible for filtering `--global` regions separately.
 */
export async function getPageSnapshot(
    accessToken: string,
    storeHash: string,
    params: SnapshotParams,
): Promise<PageSnapshot> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const qs = new URLSearchParams({
        channel_id: String(params.channelId),
        template_file: params.templateFile,
    });
    if (params.entityId) {
        qs.set('entity_id', params.entityId);
    }
    const res = await bc.get(`/content/page-widgets?${qs.toString()}`) as { data: PageSnapshot };
    return res.data;
}

/**
 * Publishes a complete destination snapshot. BigCommerce expects full region payloads,
 * not patch semantics, so the caller must send the final desired order/state.
 */
export async function publishPageWidgets(
    accessToken: string,
    storeHash: string,
    payload: PublishPayload,
): Promise<void> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const body: Record<string, unknown> = {
        channel_id: payload.channelId,
        template_file: payload.templateFile,
        regions: payload.regions as unknown as Region[],
    };
    if (payload.entityId) {
        body.entity_id = payload.entityId;
    }
    await bc.post('/content/page-widgets', body);
}

/**
 * Widget previews are server-proxied so template versions and storefront query params
 * never need to be exposed directly to the browser.
 */
export async function previewWidget(
    accessToken: string,
    storeHash: string,
    widgetTemplateUuid: string,
    widgetConfiguration: Record<string, unknown>,
    storefrontApiQueryParams?: Record<string, unknown>,
    versionUuid?: string,
): Promise<string> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const body: Record<string, unknown> = {
        widget_configuration: widgetConfiguration,
    };
    if (storefrontApiQueryParams && Object.keys(storefrontApiQueryParams).length > 0) {
        body.storefront_api_query_params = storefrontApiQueryParams;
    }
    const path = versionUuid
        ? `/content/widget-templates/${widgetTemplateUuid}/preview?version_uuid=${encodeURIComponent(versionUuid)}`
        : `/content/widget-templates/${widgetTemplateUuid}/preview`;
    const res = await bc.post(
        path,
        body,
    ) as BCItemResponse<{ html: string }>;
    return res.data.html;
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

/**
 * Creates a destination page before content is published into it for "new page" flows.
 */
export async function createPage(
    accessToken: string,
    storeHash: string,
    pageData: CreatePageData,
): Promise<BCPage> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const res = await bc.post('/content/pages', pageData) as BCItemResponse<BCPage>;
    return res.data;
}

// ── SEO metadata ─────────────────────────────────────────────────────────────

export interface BCPageSeoFields {
    meta_title: string;
    meta_description: string;
    search_keywords: string;
}

/**
 * Fetches the URL slug of a content page by ID. Used to construct the Page Builder
 * `redirectIframeUrl` deep-link after duplication — BC Page Builder does not support
 * a `pageId` query param, but it will open the page editor when given the URL slug.
 *
 * Returns `null` on any error so the caller can degrade gracefully (link omitted from toast).
 */
export async function getPageUrl(
    accessToken: string,
    storeHash: string,
    pageId: string,
    channelId: number,
): Promise<string | null> {
    try {
        const bc = bigcommerceClient(accessToken, storeHash);
        const res = await bc.get(
            `/content/pages/${pageId}?channel_id=${channelId}`,
        ) as BCItemResponse<{ url?: string }>;
        return res.data.url ?? null;
    } catch {
        return null;
    }
}

/**
 * Fetches the SEO fields of a content page. Only applicable to the `pages/page`
 * template where the entityId is a v3 Content Pages id.
 */
export async function getPageSeoFields(
    accessToken: string,
    storeHash: string,
    pageId: string,
    channelId: number,
): Promise<BCPageSeoFields> {
    const bc = bigcommerceClient(accessToken, storeHash);
    const res = await bc.get(
        `/content/pages/${pageId}?channel_id=${channelId}`,
    ) as BCItemResponse<BCPageSeoFields & { type: string }>;
    return {
        meta_title: res.data.meta_title ?? '',
        meta_description: res.data.meta_description ?? '',
        search_keywords: res.data.search_keywords ?? '',
    };
}

/**
 * Applies SEO fields to a destination content page. The `type` field is required
 * by the BC v3 PUT endpoint; for this app it is always `'page'`.
 */
export async function patchPageSeoFields(
    accessToken: string,
    storeHash: string,
    pageId: string,
    channelId: number,
    fields: BCPageSeoFields,
): Promise<void> {
    const bc = bigcommerceClient(accessToken, storeHash);
    await (bc as unknown as { put: (path: string, body: unknown) => Promise<unknown> }).put(
        `/content/pages/${pageId}`,
        { type: 'page', channel_id: channelId, ...fields },
    );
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

/**
 * Resolves a human-readable name for an entity given its template type and ID.
 * Called at duplication log-write time so the label is frozen at the moment of the
 * operation — rename or deletion of the entity later doesn't corrupt history.
 *
 * Returns null for singleton templates (no entityId), unknown template types, or
 * when the BC API call fails (label is best-effort, never blocks the copy).
 */
export async function resolveEntityLabel(
    accessToken: string,
    storeHash: string,
    templateFile: string,
    entityId: string | null | undefined,
    channelId: number,
): Promise<string | null> {
    if (!entityId) return null;

    try {
        const bc = bigcommerceClient(accessToken, storeHash);

        if (templateFile === 'pages/page') {
            const res = await bc.get(
                `/content/pages/${entityId}?channel_id=${channelId}&include_fields=name`,
            ) as BCItemResponse<{ name?: string }>;
            return res.data.name ?? null;
        }

        if (templateFile === 'pages/category') {
            const res = await bc.get(
                `/catalog/categories/${entityId}?include_fields=name`,
            ) as BCItemResponse<{ name?: string }>;
            return res.data.name ?? null;
        }

        if (templateFile === 'pages/product') {
            const res = await bc.get(
                `/catalog/products/${entityId}?include_fields=name`,
            ) as BCItemResponse<{ name?: string }>;
            return res.data.name ?? null;
        }

        if (templateFile === 'pages/brand') {
            const res = await bc.get(
                `/catalog/brands/${entityId}?include_fields=name`,
            ) as BCItemResponse<{ name?: string }>;
            return res.data.name ?? null;
        }

        if (templateFile === 'pages/blog-post') {
            // Blog posts are v2 — returns a bare object, not a { data } envelope.
            const bcV2 = bigcommerceClient(accessToken, storeHash, 'v2');
            const res = await bcV2.get(`/blog/posts/${entityId}`) as { title?: string };
            return res.title ?? null;
        }
    } catch {
        // Label resolution is best-effort — never block the copy or restore log write.
    }

    return null;
}

export interface BCWidgetTemplate {
    uuid: string;
    name: string;
    /** BC sets this to 'custom' for merchant/app-provisioned templates, absent or other for built-ins. */
    kind?: string;
}

/**
 * Returns widget templates available for a specific channel.
 *
 * For the default channel (id 1), a single unfiltered request is sufficient since all
 * templates are already visible there.
 *
 * For other channels, BC's `channel_id:in` filter only returns custom templates
 * provisioned for that specific channel — default/built-in templates are omitted.
 * We therefore make two parallel requests and merge:
 *   1. `channel_id:in=<channelId>` — custom templates for this channel only
 *   2. Unfiltered list with `kind: custom` stripped client-side — gives only the default/
 *      built-in templates that BC doesn't associate with any specific channel. The
 *      `channel_id:in` filter does not return built-ins, so the unfiltered request is
 *      the only way to retrieve them. Stripping `kind: custom` prevents other channels'
 *      custom templates from bleeding into the destination channel's mapping options.
 */
/**
 * Returns widget templates available for a specific channel.
 *
 * Two parallel requests are always made:
 *   1. `channel_id:in=<channelId>` — custom templates provisioned for this channel only.
 *   2. Unfiltered list with `kind: custom` stripped — gives only default/built-in templates
 *      that BC doesn't associate with any specific channel. Stripping custom prevents
 *      templates from other channels bleeding into the destination channel's mapping options.
 *
 * Previously, channel 1 used a single unfiltered request which returned custom templates
 * from all channels — not just channel 1. The two-request pattern fixes this for all channels.
 */
export async function listWidgetTemplatesForChannel(
    accessToken: string,
    storeHash: string,
    channelId: number,
): Promise<BCWidgetTemplate[]> {
    const bc = bigcommerceClient(accessToken, storeHash);

    const [channelRes, allRes] = await Promise.all([
        bc.get(`/content/widget-templates?limit=250&channel_id:in=${channelId}`) as Promise<BCListResponse<BCWidgetTemplate>>,
        bc.get('/content/widget-templates?limit=250') as Promise<BCListResponse<BCWidgetTemplate>>,
    ]);

    // Channel-scoped request returns custom templates for this channel only.
    const channelTemplates = channelRes.data ?? [];

    // Unfiltered request returns everything — strip custom so only default/built-in
    // templates are merged in. Custom templates from other channels must not appear.
    const defaultTemplates = (allRes.data ?? []).filter((t) => t.kind !== 'custom');

    const seen = new Set(channelTemplates.map((t) => t.uuid));
    for (const t of defaultTemplates) {
        if (!seen.has(t.uuid)) {
            channelTemplates.push(t);
            seen.add(t.uuid);
        }
    }
    return channelTemplates;
}
