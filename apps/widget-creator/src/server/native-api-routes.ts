/**
 * @module server/native-api-routes
 *
 * Core app API routes that handle BC OAuth lifecycle callbacks and app session management.
 * These are the first routes registered in `createApp` so they take priority over all
 * feature-specific routes.
 *
 * Route summary:
 * - GET  /api/health      — liveness check (always 200 when the server is up)
 * - GET  /api/ready       — readiness check (200 when Postgres is reachable)
 * - GET  /api/plan        — current store's plan entitlements (auth required)
 * - GET  /api/platform/context — platform context + CMS content for the billing page
 * - GET  /api/auth        — BC OAuth install callback; sets session cookie and redirects
 * - GET  /api/load        — BC app load callback; verifies JWT, sets session, redirects
 * - POST /api/logout      — clears session cookie; CSRF-protected via origin check
 * - GET  /api/uninstall   — BC uninstall callback; clears store data and notifies Platform API
 * - GET  /api/removeUser  — BC user removal callback
 */
import type { Hono } from 'hono';
import {
    createClearSessionCookieHeader,
    createSessionCookieHeader,
    hasTrustedAppOrigin,
} from '@arcane/embed/core';
import type { SessionProps } from '@/types';
import { errorResponse, jsonResponse } from './http';

const getSession = async (request: Request) => {
    const { getSessionFromRequest } = await import('@/lib/auth');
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

    if (setCookie) {
        headers.append('set-cookie', setCookie);
    }

    return new Response(null, { headers, status });
};

/** Registers all native (BC lifecycle + session) route handlers on the Hono application instance. */
export function registerNativeApiRoutes(app: Hono) {
    app.get('/api/health', (context) => context.json({ status: 'ok' }));

    app.get('/api/ready', async (context) => {
        try {
            const { default: prisma } = await import('@/lib/prisma');
            await prisma.$queryRaw`SELECT 1`;
            return context.json({ db: 'ok', status: 'ok' });
        } catch {
            return context.json({ db: 'error', status: 'unavailable' }, 503);
        }
    });

    app.get('/api/plan', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const { getOrCreatePlan } = await import('@/lib/db');
            const plan = await getOrCreatePlan(session.storeHash);

            return jsonResponse({
                storeHash: session.storeHash,
                isAdmin: Boolean(process.env.ADMIN_STORE_HASH && session.storeHash === process.env.ADMIN_STORE_HASH),
                tier: plan.tier,
                channelCount: plan.channelCount,
                lockedChannelId: plan.lockedChannelId ?? null,
                activatedChannelIds: plan.activatedChannelIds,
                billingStatus: plan.billingStatus,
                cancelScheduledAt: plan.cancelScheduledAt,
                currentPeriodEnd: plan.currentPeriodEnd,
            });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.get('/api/platform/context', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const { getPlatformContext } = await import('@/lib/platform');
            return jsonResponse(await getPlatformContext(session.storeHash));
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.get('/api/auth', async (context) => {
        try {
            const {
                encodePayload,
                getAppOrigin,
                getBCAuth,
                setSession,
            } = await import('@/lib/auth');
            const { syncPlatformInstall } = await import('@/lib/platform');
            const session = await getBCAuth(queryParams(context.req.raw));
            const encodedContext = encodePayload(session);

            await setSession(session);
            Promise.resolve(syncPlatformInstall(session, 'install')).catch(() => {});

            const url = new URL('/', getAppOrigin());
            const storeHash = getStoreHash(session);
            if (storeHash) {
                url.searchParams.set('context', `store/${storeHash}`);
            }

            return redirectResponse(url, encodedContext);
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.get('/api/load', async (context) => {
        try {
            const {
                encodePayload,
                getAppOrigin,
                getBCVerify,
                setSession,
            } = await import('@/lib/auth');
            const { getOrCreatePlan } = await import('@/lib/db');
            const { recordEvent } = await import('@/lib/events');
            const { syncPlatformInstall } = await import('@/lib/platform');
            const session = await getBCVerify(queryParams(context.req.raw));
            const encodedContext = encodePayload(session);

            await setSession(session);
            Promise.resolve(syncPlatformInstall(session, 'load')).catch(() => {});

            const storeHash = getStoreHash(session);
            if (storeHash) {
                await getOrCreatePlan(storeHash).catch(() => {});
                recordEvent(storeHash, 'page.loaded');
            }

            const appOrigin = getAppOrigin();
            const targetUrl = new URL(session.url ?? '/', appOrigin);
            const redirect = new URL(`${targetUrl.pathname}${targetUrl.search}${targetUrl.hash}`, appOrigin);
            if (storeHash) {
                redirect.searchParams.set('context', `store/${storeHash}`);
            }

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

            const { getSessionFromRequest, logoutUser } = await import('@/lib/auth');
            const session = await getSessionFromRequest(context.req.raw);
            await logoutUser(session);

            return emptyResponse(204, createClearSessionCookieHeader());
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.get('/api/uninstall', async (context) => {
        try {
            const { getBCVerify, removeDataStore } = await import('@/lib/auth');
            const { syncPlatformUninstall } = await import('@/lib/platform');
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
            const { getBCVerify, removeUserData } = await import('@/lib/auth');
            const session = await getBCVerify(queryParams(context.req.raw));

            await removeUserData(session);
            return emptyResponse();
        } catch (error) {
            return errorResponse(context, error);
        }
    });
}
