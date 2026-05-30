/**
 * @module server/routes/media-routes
 * Media library routes for Canvas — browser-to-R2 direct uploads via presigned URLs.
 *
 * Routes:
 *   POST /api/media/upload-url  — issue a presigned PUT URL for a direct browser upload
 *   GET  /api/media             — list media objects for the store
 *   DELETE /api/media/:uuid     — delete a media object
 *
 * Upload flow:
 *   1. Client POSTs filename + contentType to /api/media/upload-url.
 *   2. Server validates session, checks tier quota, constructs the store-scoped R2 key,
 *      and returns a short-lived presigned PUT URL + the final CDN URL.
 *   3. Client PUTs the file bytes directly to R2 — no bytes flow through Railway.
 *   4. Client inserts the CDN URL into the GrapesJS asset manager.
 *
 * Tenant isolation:
 *   All keys are prefixed with `stores/{storeHash}/media/`. The server constructs
 *   the key from the validated session — the client never supplies a raw key.
 *
 * Quota enforcement:
 *   The server sums the byte sizes of all objects under the store's media prefix
 *   before issuing an upload URL. Uploads are rejected when the store is at or
 *   above its tier quota. This is a soft check (no atomic reservation) — slightly
 *   over-quota uploads are possible under concurrent load, but rare in practice.
 */
import { randomUUID } from 'node:crypto';
import type { Hono } from 'hono';
import { getSessionFromRequest } from '@/lib/auth';
import {
    getPresignedUploadUrl,
    listObjects,
    deleteObject,
    mediaKey,
    mediaCdnUrl,
} from '@/lib/r2';
import { getOrCreatePlan } from '@/lib/db';
import { canUploadMedia } from '@/lib/services/plan-enforcer';
import { CANVAS_PLAN_FEATURES } from '@/lib/billing/catalog';
import type { PlanTier } from '@/types';
import { jsonResponse, errorResponse, createHttpError } from '../http';

/** Allowed MIME types for media uploads. Videos are deferred to V2. */
const ALLOWED_CONTENT_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'image/avif',
]);

/** Sanitises a filename to be safe as an R2 key segment. */
function sanitiseFilename(name: string): string {
    return name
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, '-')
        .replace(/-+/g, '-')
        .slice(0, 200);
}

/** Returns the media prefix for a store. Always store-scoped. */
function mediaPrefix(storeHash: string): string {
    return `stores/${storeHash}/media/`;
}

export function registerMediaRoutes(app: Hono) {
    /**
     * Issues a presigned PUT URL for a direct browser-to-R2 upload.
     *
     * The server:
     *   - Validates the session and plan tier.
     *   - Checks that the tier allows media uploads at all.
     *   - Sums current media usage and rejects if over quota.
     *   - Constructs a UUID-prefixed store-scoped key.
     *   - Returns a 5-minute presigned PUT URL and the final CDN URL.
     *
     * The UUID prefix in the key ensures uniqueness and prevents filename
     * collisions without needing a separate DB table for media metadata.
     */
    app.post('/api/media/upload-url', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const plan = await getOrCreatePlan(session.storeHash);

            if (!canUploadMedia(plan.tier)) {
                throw createHttpError(403, 'Media uploads are not available on the Free plan. Upgrade to Starter or higher.');
            }

            const body = await context.req.json() as {
                filename?: string;
                contentType?: string;
                size?: number;
            };

            const filename = typeof body.filename === 'string' ? body.filename.trim() : '';
            const contentType = typeof body.contentType === 'string' ? body.contentType.trim() : '';
            const fileSize = typeof body.size === 'number' ? body.size : 0;

            if (!filename) throw createHttpError(400, 'filename is required');
            if (!contentType) throw createHttpError(400, 'contentType is required');
            if (!ALLOWED_CONTENT_TYPES.has(contentType)) {
                throw createHttpError(415, `Unsupported file type: ${contentType}. Allowed: JPEG, PNG, GIF, WebP, AVIF.`);
            }

            // Enforce per-tier media quota by summing current usage.
            const features = CANVAS_PLAN_FEATURES[plan.tier as PlanTier];
            if (features && features.mediaQuotaBytes > 0) {
                const objects = await listObjects(mediaPrefix(session.storeHash));
                const usedBytes = objects.reduce((sum, obj) => sum + obj.size, 0);
                if (usedBytes + fileSize > features.mediaQuotaBytes) {
                    const usedMB = Math.round(usedBytes / 1_048_576);
                    const quotaMB = Math.round(features.mediaQuotaBytes / 1_048_576);
                    throw createHttpError(
                        413,
                        `Media quota exceeded (${usedMB}MB used of ${quotaMB}MB). Delete files or upgrade your plan.`,
                    );
                }
            }

            const uuid = randomUUID();
            const safeFilename = sanitiseFilename(filename);
            const key = mediaKey(session.storeHash, uuid, safeFilename);

            const uploadUrl = await getPresignedUploadUrl(key, contentType, { expiresIn: 300 });
            const cdnUrl = mediaCdnUrl(key);

            return jsonResponse({ uploadUrl, cdnUrl, key }, 200);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /**
     * Lists media objects for the authenticated store.
     * Returns key, CDN URL, size (bytes), and lastModified for each object.
     * The client uses this to populate the GrapesJS asset manager on open.
     */
    app.get('/api/media', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const objects = await listObjects(mediaPrefix(session.storeHash));

            const media = objects.map((obj) => ({
                key: obj.key,
                url: mediaCdnUrl(obj.key),
                size: obj.size,
                lastModified: obj.lastModified.toISOString(),
                // Extract the original filename from the key (strip uuid- prefix).
                filename: obj.key.split('/').pop()?.replace(/^[0-9a-f-]{36}-/, '') ?? '',
            }));

            return jsonResponse(media);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /**
     * Deletes a media object from R2.
     *
     * The `key` is passed as a query param (URL-encoded). The server verifies
     * that the key starts with the session store's media prefix before deleting —
     * a store cannot delete another store's objects even if they guess the key.
     */
    app.delete('/api/media', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const key = new URL(context.req.url).searchParams.get('key') ?? '';

            if (!key) throw createHttpError(400, 'key is required');

            // Ownership check: key must be under this store's prefix.
            const expectedPrefix = mediaPrefix(session.storeHash);
            if (!key.startsWith(expectedPrefix)) {
                throw createHttpError(403, 'Forbidden');
            }

            await deleteObject(key);
            return new Response(null, { status: 204 });
        } catch (error) {
            return errorResponse(context, error);
        }
    });
}
