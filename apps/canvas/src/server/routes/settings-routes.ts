/**
 * @module server/routes/settings-routes
 * Store-level editor settings (brand color, font, logo, custom CSS).
 *
 * Routes:
 *   GET  /api/settings  — return current store settings
 *   PUT  /api/settings  — update store settings
 *
 * Settings are injected into the GrapesJS editor preview CSS on load so
 * merchants see accurate on-brand colours and fonts while editing. Design
 * tokens are also emitted as CSS variables during publish; customCss remains
 * preview-only.
 *
 * Logo upload follows the same presigned-URL flow as media:
 *   POST /api/settings/logo-upload-url  — issue a presigned PUT URL for logo upload
 * The client PUTs the logo directly to R2, then saves the CDN URL via PUT /api/settings.
 */
import type { Hono } from 'hono';
import { getSessionFromRequest, getStoreToken } from '@/lib/auth';
import { getOrCreateStoreSettings, updateStoreSettings } from '@/lib/db';
import { normalizeDesignTokens } from '@/lib/design-tokens';
import { Prisma } from '@/lib/generated/prisma/client';
import { logger } from '@/lib/logger';
import { getPresignedUploadUrl, mediaCdnUrl } from '@/lib/r2';
import { getStoreInfo } from '@/lib/services/bigcommerce';
import { jsonResponse, errorResponse, createHttpError } from '../http';

/** R2 key for the store logo — a single well-known path per store. */
function logoKey(storeHash: string): string {
    return `stores/${storeHash}/settings/logo`;
}

/** Builds the canonical BigCommerce-hosted storefront URL from a store hash. */
function fallbackStorefrontUrl(storeHash: string): string {
    return `https://store-${storeHash}.mybigcommerce.com`;
}

export function registerSettingsRoutes(app: Hono) {
    /** Returns the current store settings. Creates a default row if none exists. */
    app.get('/api/settings', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            let settings = await getOrCreateStoreSettings(session.storeHash);
            if (!settings.storefrontUrl) {
                // Install/load bootstrap caches this value asynchronously. Fetch
                // it on demand too so editor preview links work on first open
                // and after older stores without a cached domain are loaded.
                // This lookup is best-effort: settings must still load if the
                // BC token is temporarily unavailable or the store endpoint is
                // down, otherwise the entire app shell fails to render.
                try {
                    const storeInfo = await getStoreInfo(getStoreToken(session), session.storeHash);
                    if (storeInfo.secure_url) {
                        settings = await updateStoreSettings(session.storeHash, {
                            storefrontUrl: storeInfo.secure_url,
                        });
                    }
                } catch (error) {
                    logger.warn(
                        { storeHash: session.storeHash },
                        `Failed to refresh Canvas storefront URL: ${error instanceof Error ? error.message : String(error)}`,
                    );
                }
            }
            const storefrontUrl = settings.storefrontUrl ?? fallbackStorefrontUrl(session.storeHash);
            return jsonResponse({
                brandColor: settings.brandColor ?? null,
                brandFont: settings.brandFont ?? null,
                customCss: settings.customCss ?? null,
                designTokens: normalizeDesignTokens(
                    settings.designTokensJson,
                    settings.brandColor,
                    settings.brandFont,
                ),
                logoUrl: settings.logoUrl ?? null,
                storefrontUrl,
            });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /**
     * Updates store settings. All fields are optional — only provided fields
     * are written. Passing `null` explicitly clears a field.
     */
    app.put('/api/settings', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const body = await context.req.json() as {
                brandColor?: string | null;
                brandFont?: string | null;
                customCss?: string | null;
                designTokens?: unknown;
                logoUrl?: string | null;
            };

            // Validate customCss length — prevents merchants pasting huge blobs.
            if (typeof body.customCss === 'string' && body.customCss.length > 50_000) {
                throw createHttpError(400, 'customCss must be under 50,000 characters');
            }

            const settings = await updateStoreSettings(session.storeHash, {
                brandColor: body.brandColor,
                brandFont: body.brandFont,
                customCss: body.customCss,
                designTokensJson: body.designTokens !== undefined
                    ? normalizeDesignTokens(body.designTokens, body.brandColor, body.brandFont) as unknown as Prisma.InputJsonValue
                    : undefined,
                logoUrl: body.logoUrl,
            });

            return jsonResponse({
                brandColor: settings.brandColor ?? null,
                brandFont: settings.brandFont ?? null,
                customCss: settings.customCss ?? null,
                designTokens: normalizeDesignTokens(
                    settings.designTokensJson,
                    settings.brandColor,
                    settings.brandFont,
                ),
                logoUrl: settings.logoUrl ?? null,
            });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /**
     * Issues a presigned PUT URL for uploading the store logo directly to R2.
     * The logo lives at a fixed well-known key (not UUID-prefixed) so each new
     * upload automatically replaces the previous one with no cleanup needed.
     *
     * After the upload completes, the client saves the CDN URL via PUT /api/settings.
     */
    app.post('/api/settings/logo-upload-url', async (context) => {
        try {
            const session = await getSessionFromRequest(context.req.raw);
            const body = await context.req.json() as { contentType?: string };
            const contentType = typeof body.contentType === 'string' ? body.contentType.trim() : '';

            const allowed = new Set(['image/jpeg', 'image/png', 'image/webp']);
            if (!contentType || !allowed.has(contentType)) {
                throw createHttpError(415, 'Logo must be JPEG, PNG, or WebP');
            }

            const key = logoKey(session.storeHash);
            const uploadUrl = await getPresignedUploadUrl(key, contentType, { expiresIn: 300 });
            const cdnUrl = mediaCdnUrl(key);

            return jsonResponse({ uploadUrl, cdnUrl });
        } catch (error) {
            return errorResponse(context, error);
        }
    });
}
