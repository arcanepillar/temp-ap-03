/**
 * @module server/routes/catalog-routes
 * BC Catalog API routes for the Canvas block pickers.
 *
 * Routes:
 *   GET /api/catalog/products    — list products (optional ?keyword=, ?categoryId=, ?brandId=)
 *   GET /api/catalog/products/:id — get full product detail for publish-time data baking
 *   GET /api/catalog/categories  — list categories
 *   GET /api/catalog/brands      — list brands
 *
 * These routes power the block pickers in the editor (e.g. product card block
 * lets the merchant pick a product). Results are not paginated — 250 items max
 * per call. The client caches responses with React Query (stale-time: session).
 *
 * Product data fetched via GET /api/catalog/products/:id is baked into the
 * published HTML at save time — it is static and does not auto-update when the
 * merchant changes prices in BC. The editor UI shows "Last synced: [date]" on
 * product blocks and provides a "Refresh product data" action.
 */
import type { Hono } from 'hono';
import { getSessionFromRequest, getStoreToken } from '@/lib/auth';
import {
    listProducts,
    listProductsByBrand,
    listProductsByCategory,
    getProducts,
    listCategories,
    listBrands,
    listBlogPosts,
    getBlogPosts,
} from '@/lib/services/bigcommerce';
import { jsonResponse, errorResponse, parsePositiveInteger } from '../http';

export function registerCatalogRoutes(app: Hono) {
    /**
     * Lists products for the block picker.
     * Supports optional filtering by keyword, categoryId, or brandId.
     * Growth+ tier required to use BC product blocks — the client enforces this
     * via PlanGate; the server does not re-check here as blocks with product
     * data embedded in project JSON are harmless until the page is published.
     */
    app.get('/api/catalog/products', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const params = new URL(context.req.url).searchParams;
            const keyword = params.get('keyword') ?? undefined;
            const categoryIdStr = params.get('categoryId');
            const brandIdStr = params.get('brandId');

            const accessToken = getStoreToken(session);

            let products;
            if (categoryIdStr) {
                const categoryId = parsePositiveInteger(categoryIdStr, 'categoryId');
                products = await listProductsByCategory(
                    accessToken,
                    session.storeHash,
                    categoryId,
                    keyword,
                );
            } else if (brandIdStr) {
                const brandId = parsePositiveInteger(brandIdStr, 'brandId');
                products = await listProductsByBrand(accessToken, session.storeHash, brandId);
            } else {
                products = await listProducts(accessToken, session.storeHash, keyword);
            }

            return jsonResponse(products);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /**
     * Returns full product detail for one or more products.
     * Used at save time to bake static product data (price, image, name) into
     * the compiled HTML. Accepts a comma-separated `ids` query param.
     *
     * Example: GET /api/catalog/products/detail?ids=123,456,789
     */
    app.get('/api/catalog/products/detail', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const idsParam = new URL(context.req.url).searchParams.get('ids') ?? '';
            const ids = idsParam
                .split(',')
                .map((s) => parseInt(s.trim(), 10))
                .filter((n) => !Number.isNaN(n) && n > 0);

            if (ids.length === 0) return jsonResponse([]);

            const accessToken = getStoreToken(session);
            const products = await getProducts(accessToken, session.storeHash, ids);
            return jsonResponse(products);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /** Lists all visible categories for the block picker. */
    app.get('/api/catalog/categories', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const accessToken = getStoreToken(session);
            const categories = await listCategories(accessToken, session.storeHash);
            return jsonResponse(categories);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /** Lists all brands for the block picker. */
    app.get('/api/catalog/brands', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const accessToken = getStoreToken(session);
            const brands = await listBrands(accessToken, session.storeHash);
            return jsonResponse(brands);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /**
     * Lists published blog posts for the blog posts block picker.
     * Uses BC v2 /blog/posts — the only available endpoint for blog content.
     * Growth+ tier required (same gate as BC product blocks).
     */
    app.get('/api/catalog/blog-posts', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const accessToken = getStoreToken(session);
            const posts = await listBlogPosts(accessToken, session.storeHash);
            return jsonResponse(posts.map(({ id, title, url, published_date, thumbnail_path, summary, author }) => ({
                id, title, url, published_date, thumbnail_path, summary, author,
            })));
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /**
     * Fetches full blog post details for specific IDs — used at publish time to
     * bake post data into static HTML, matching the product data bake pattern.
     */
    app.get('/api/catalog/blog-posts/detail', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const idsParam = new URL(context.req.url).searchParams.get('ids') ?? '';
            const ids = idsParam
                .split(',')
                .map((s) => Number.parseInt(s.trim(), 10))
                .filter((n) => Number.isInteger(n) && n > 0)
                .slice(0, 12);
            if (ids.length === 0) return jsonResponse([]);
            const accessToken = getStoreToken(session);
            const posts = await getBlogPosts(accessToken, session.storeHash, ids);
            return jsonResponse(posts);
        } catch (error) {
            return errorResponse(context, error);
        }
    });
}
