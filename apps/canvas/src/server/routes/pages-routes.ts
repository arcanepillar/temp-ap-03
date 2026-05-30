/**
 * @module server/routes/pages-routes
 * BC Content Pages API routes for the Canvas editor.
 *
 * Routes:
 *   GET  /api/pages        — list pages for a channel (page picker)
 *   POST /api/pages        — create a new BC page (blank canvas)
 *   GET  /api/channels     — list store channels (channel picker)
 *
 * Auth: all routes require a valid session cookie. The BC access token is
 * fetched from the DB for each request — it is never sent to the client.
 */
import type { Hono } from 'hono';
import { getSessionFromRequest, getStoreToken } from '@/lib/auth';
import {
    createPage,
    getPage,
    listChannels,
    listPages,
    updatePageOptions,
} from '@/lib/services/bigcommerce';
import { listPageProjectsForChannel } from '@/lib/db';
import { jsonResponse, errorResponse, createHttpError, parsePositiveInteger } from '../http';

interface CanvasPageMetadata {
    currentRevision: number;
    lastPublishedAt: string | null;
    productDataStaleAt: string | null;
    qualityScore: number | null;
    status: string;
}

/** Extracts the compact score from the stored publish quality snapshot. */
function getQualityScore(value: unknown): number | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const score = (value as { score?: unknown }).score;
    return typeof score === 'number' && Number.isFinite(score) ? Math.round(score) : null;
}

export function registerPagesRoutes(app: Hono) {
    /**
     * Returns all content pages for the given channel.
     * The client renders the list in the page picker and filters to `type: 'page'`.
     */
    app.get('/api/pages', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const channelId = parsePositiveInteger(
                new URL(context.req.url).searchParams.get('channelId') ?? '',
                'channelId',
            );
            const accessToken = getStoreToken(session);
            const [pages, projects] = await Promise.all([
                listPages(accessToken, session.storeHash, channelId),
                listPageProjectsForChannel(session.storeHash, channelId),
            ]);
            const projectByPageId = new Map(
                projects.map((project) => [project.bcPageId, project]),
            );

            return jsonResponse(pages.map((page) => {
                const project = projectByPageId.get(String(page.id));
                const canvasProject: CanvasPageMetadata | null = project
                    ? {
                        currentRevision: project.currentRevision,
                        lastPublishedAt: project.lastPublishedAt?.toISOString() ?? null,
                        productDataStaleAt: project.productDataStaleAt?.toISOString() ?? null,
                        qualityScore: getQualityScore(project.latestQualityReportJson),
                        status: project.status,
                    }
                    : null;
                return { ...page, canvasProject };
            }));
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /**
     * Returns a single BC content page by ID. Used by the editor to display
     * the page name in the toolbar without requiring a full page list fetch.
     */
    app.get('/api/pages/:pageId', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const pageId = parsePositiveInteger(context.req.param('pageId'), 'pageId');
            const channelId = parsePositiveInteger(
                new URL(context.req.url).searchParams.get('channelId') ?? '',
                'channelId',
            );
            const accessToken = getStoreToken(session);
            const page = await getPage(accessToken, session.storeHash, pageId, channelId);
            return jsonResponse(page);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /**
     * Creates a new BC content page and returns the bare page record.
     * The client calls this when the merchant clicks "New page" in Canvas.
     * The page body is empty — the editor will populate it on first save.
     */
    app.post('/api/pages', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const body = await context.req.json() as {
                name?: string;
                channelId?: number;
            };

            const name = typeof body.name === 'string' ? body.name.trim() : '';
            const channelId = typeof body.channelId === 'number' ? body.channelId : 0;

            if (!name) throw createHttpError(400, 'name is required');
            if (!channelId) throw createHttpError(400, 'channelId is required');

            const accessToken = getStoreToken(session);
            const page = await createPage(accessToken, session.storeHash, {
                name,
                type: 'page',
                channel_id: channelId,
                is_visible: false, // draft until the merchant publishes from Canvas
            });

            return jsonResponse(page, 201);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /**
     * Updates page metadata (title, visibility, type, URL, meta) without
     * touching the page body or Canvas marker. The Canvas editor calls this
     * from the Page Options panel — it is separate from the main save flow so
     * merchants can update settings without re-publishing content.
     */
    app.patch('/api/pages/:pageId', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const pageId = parsePositiveInteger(context.req.param('pageId'), 'pageId');
            const body = await context.req.json() as {
                channelId?: number;
                name?: string;
                is_visible?: boolean;
                type?: 'page' | 'raw';
                meta_title?: string;
                meta_description?: string;
                search_keywords?: string;
                url?: string;
            };

            const channelId = typeof body.channelId === 'number' ? body.channelId : 0;
            if (!channelId) throw createHttpError(400, 'channelId is required');

            const accessToken = getStoreToken(session);
            const updated = await updatePageOptions(
                accessToken,
                session.storeHash,
                pageId,
                channelId,
                {
                    name: body.name,
                    is_visible: body.is_visible,
                    type: body.type,
                    meta_title: body.meta_title,
                    meta_description: body.meta_description,
                    search_keywords: body.search_keywords,
                    url: body.url,
                },
            );
            return jsonResponse(updated);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /**
     * Returns the active storefront channels for the store.
     * Used to populate the channel picker in the Canvas shell.
     */
    app.get('/api/channels', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const accessToken = getStoreToken(session);
            const channels = await listChannels(accessToken, session.storeHash);
            return jsonResponse(channels);
        } catch (error) {
            return errorResponse(context, error);
        }
    });
}
