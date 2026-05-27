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

    /**
     * Returns the current session's store hash. Used by the import panel to detect
     * cross-store imports (file's storeHash ≠ current store) and trigger widget remapping.
     */
    app.get('/api/session-info', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            return jsonResponse({ storeHash: session.storeHash });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.get('/api/plan', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const { getOrCreatePlan } = await import('@/lib/db');
            const plan = await getOrCreatePlan(session.storeHash);
            const limit = plan.tier === 'free' ? 5 : Infinity;
            const remaining = plan.tier === 'free'
                ? Math.max(0, limit - plan.duplicateCount)
                : Infinity;

            return jsonResponse({
                tier: plan.tier,
                duplicateCount: plan.duplicateCount,
                limit,
                remaining,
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
