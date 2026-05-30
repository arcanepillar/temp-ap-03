/**
 * @module server/routes/native-api-routes
 * Core BigCommerce lifecycle routes and health checks for the Canvas app.
 *
 * Routes:
 *   GET /api/health       — lightweight liveness probe (no DB)
 *   GET /api/ready        — readiness probe (requires DB connection)
 *   GET /api/auth         — BC OAuth install callback
 *   GET /api/load         — BC signed-payload app load
 *   POST /api/logout      — clear session cookie
 *   GET /api/uninstall    — BC uninstall callback
 *   GET /api/removeUser   — BC remove-user callback
 *   GET /api/plan         — current plan info for the authenticated store
 *   GET /api/platform/context — Platform API store context for app shell
 */
import type { Hono } from 'hono';
import {
    createClearSessionCookieHeader,
    createSessionCookieHeader,
    hasTrustedAppOrigin,
} from '@arcane/embed/core';
import type { SessionProps } from '@/types';
import prisma from '@/lib/prisma';
import {
    encodePayload,
    getAppOrigin,
    getBCAuth,
    getBCVerify,
    getSessionFromRequest,
    logoutUser,
    removeDataStore,
    removeUserData,
    setSession,
} from '@/lib/auth';
import { getOrCreatePlan, upsertStoreSettings } from '@/lib/db';
import { ensureWebhook, getStoreInfo } from '@/lib/services/bigcommerce';
import {
    getPlatformContext,
    syncPlatformInstall,
    syncPlatformUninstall,
} from '@/lib/platform';
import { errorResponse, jsonResponse } from '../http';

const getSession = async (request: Request) => {
    return getSessionFromRequest(request);
};

const getStoreHash = (session: SessionProps) => {
    const contextString = session.context ?? session.sub ?? '';
    return contextString.split('/')[1] || '';
};

const queryParams = (request: Request) =>
    Object.fromEntries(new URL(request.url).searchParams.entries());

const redirectResponse = (url: URL, sessionCookie?: string) => {
    const headers = new Headers({ location: url.toString() });
    if (sessionCookie) {
        headers.append('set-cookie', createSessionCookieHeader(sessionCookie));
    }
    return new Response(null, { headers, status: 302 });
};

const emptyResponse = (status = 200, setCookie?: string) => {
    const headers = new Headers();
    if (setCookie) headers.append('set-cookie', setCookie);
    return new Response(null, { headers, status });
};

/**
 * Bootstraps store-level resources that only need to run once per install/load.
 * Runs fire-and-forget so it never delays the install/load redirect.
 *
 * 1. Caches the store's primary storefront domain in StoreSettings so the
 *    editor preview button can open `{storefrontUrl}{page.url}` immediately.
 * 2. Registers the `store/product/updated` BC webhook so Canvas can auto-flag
 *    pages with stale product data when a merchant updates a product in BC.
 */
async function bootstrapStore(storeHash: string, accessToken: string): Promise<void> {
    const appOrigin = getAppOrigin();

    await Promise.allSettled([
        // Cache storefront URL for preview links.
        getStoreInfo(accessToken, storeHash).then((info) =>
            upsertStoreSettings(storeHash, { storefrontUrl: info.secure_url }),
        ),
        // Register product-updated webhook idempotently; load callbacks can be
        // replayed often and duplicate hooks would duplicate stale-page work.
        ensureWebhook(
            accessToken,
            storeHash,
            'store/product/updated',
            `${appOrigin}/api/webhooks/product-updated`,
        ).catch(() => {
            // Ignore registration failures — the webhook is best-effort.
            // It will be re-attempted on the next install/load.
        }),
    ]);
}

export function registerNativeApiRoutes(app: Hono) {
    app.get('/api/health', (context) => context.json({ status: 'ok' }));

    app.get('/api/ready', async (context) => {
        try {
            await prisma.$queryRaw`SELECT 1`;
            return context.json({ db: 'ok', status: 'ok' });
        } catch {
            return context.json({ db: 'error', status: 'unavailable' }, 503);
        }
    });

    /** OAuth install callback — exchanges code for access token, persists session, redirects into app. */
    app.get('/api/auth', async (context) => {
        try {
            const session = await getBCAuth(queryParams(context.req.raw));
            const encodedContext = encodePayload(session);

            await setSession(session);
            Promise.resolve(syncPlatformInstall(session, 'install')).catch(() => {});

            const storeHash = getStoreHash(session);
            // Bootstrap store resources (storefront URL cache + webhook) fire-and-forget.
            const token = session.access_token;
            if (storeHash && token) {
                Promise.resolve(bootstrapStore(storeHash, token)).catch(() => {});
            }

            const url = new URL('/', getAppOrigin());
            if (storeHash) url.searchParams.set('context', `store/${storeHash}`);

            return redirectResponse(url, encodedContext);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /** Signed-payload load — verifies BC JWT, reissues session cookie, redirects back into app. */
    app.get('/api/load', async (context) => {
        try {
            const session = await getBCVerify(queryParams(context.req.raw));
            const encodedContext = encodePayload(session);

            await setSession(session);
            Promise.resolve(syncPlatformInstall(session, 'load')).catch(() => {});

            const storeHash = getStoreHash(session);
            if (storeHash) {
                // Lazily materialise the plan row so billing routes never 404.
                await getOrCreatePlan(storeHash).catch(() => {});
                // Bootstrap store resources (storefront URL + webhook) fire-and-forget.
                if (session.access_token) {
                    Promise.resolve(bootstrapStore(storeHash, session.access_token)).catch(() => {});
                }
            }

            const appOrigin = getAppOrigin();
            const targetUrl = new URL(session.url ?? '/', appOrigin);
            const redirect = new URL(`${targetUrl.pathname}${targetUrl.search}${targetUrl.hash}`, appOrigin);
            if (storeHash) redirect.searchParams.set('context', `store/${storeHash}`);

            return redirectResponse(redirect, encodedContext);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/logout', async (context) => {
        try {
            if (!hasTrustedAppOrigin(context.req.raw)) {
                throw Object.assign(new Error('Forbidden'), { status: 403 });
            }
            const session = await getSessionFromRequest(context.req.raw);
            await logoutUser(session);
            return emptyResponse(204, createClearSessionCookieHeader());
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /** Uninstall callback — soft-deletes BC access token, preserves plan/billing history. */
    app.get('/api/uninstall', async (context) => {
        try {
            const session = await getBCVerify(queryParams(context.req.raw));
            await removeDataStore(session);
            Promise.resolve(syncPlatformUninstall(session)).catch(() => {});
            return emptyResponse();
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.get('/api/removeUser', async (context) => {
        try {
            const session = await getBCVerify(queryParams(context.req.raw));
            await removeUserData(session);
            return emptyResponse();
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /** Returns the current plan's entitlement state for the authenticated store. */
    app.get('/api/plan', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const plan = await getOrCreatePlan(session.storeHash);
            return jsonResponse({
                tier: plan.tier,
                billingStatus: plan.billingStatus,
                cancelScheduledAt: plan.cancelScheduledAt ?? null,
                currentPeriodEnd: plan.currentPeriodEnd ?? null,
                trialEndsAt: plan.trialEndsAt ?? null,
            });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.get('/api/platform/context', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            return jsonResponse(await getPlatformContext(session.storeHash));
        } catch (error) {
            return errorResponse(context, error);
        }
    });
}
