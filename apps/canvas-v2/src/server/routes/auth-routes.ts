/**
 * @module server/routes/auth-routes
 * BigCommerce install/load/uninstall routes for Canvas V2. The route contract
 * mirrors the existing Hono apps while staying independent from legacy Canvas.
 */
import type { Context, Hono } from 'hono';
import { createClearSessionCookieHeader, createSessionCookieHeader } from '@arcane/embed/core';
import { getOrCreateCanvasPlan } from '@/lib/plans';
import { getStoreHashFromAuthSession, type CanvasAuthSession } from '@/lib/auth-db';

type ErrorWithStatus = Error & { status?: number; statusCode?: number };

/** Converts URLSearchParams into the query shape expected by the shared auth helper. */
function queryParams(request: Request): Record<string, string> {
  return Object.fromEntries(new URL(request.url).searchParams.entries());
}

/** Normalizes route errors without leaking unexpected internals to merchants. */
function errorResponse(context: Context, error: unknown) {
  const rawStatus = typeof (error as ErrorWithStatus)?.status === 'number'
    ? (error as ErrorWithStatus).status
    : typeof (error as ErrorWithStatus)?.statusCode === 'number'
      ? (error as ErrorWithStatus).statusCode
      : undefined;
  const status = rawStatus ?? 500;
  const message = status >= 500 ? 'Internal Server Error' : error instanceof Error ? error.message : 'Request failed.';

  return new Response(JSON.stringify({ message }), {
    headers: { 'content-type': 'application/json; charset=utf-8' },
    status,
  });
}

/** Redirects while setting the embedded-app session cookie. */
function redirectResponse(url: URL, encodedSession?: string): Response {
  const headers = new Headers({ location: url.toString() });
  if (encodedSession) headers.append('set-cookie', createSessionCookieHeader(encodedSession));

  return new Response(null, { headers, status: 302 });
}

/** Returns an empty webhook response, optionally clearing session cookies. */
function emptyResponse(status = 200, setCookie?: string): Response {
  const headers = new Headers();
  if (setCookie) headers.append('set-cookie', setCookie);

  return new Response(null, { headers, status });
}

/** Builds a same-origin redirect target from BigCommerce load payload data. */
function buildLoadRedirect(appOrigin: string, session: CanvasAuthSession): URL {
  const targetUrl = new URL(session.url ?? '/', appOrigin);
  const redirect = new URL(`${targetUrl.pathname}${targetUrl.search}${targetUrl.hash}`, appOrigin);
  const storeHash = getStoreHashFromAuthSession(session);
  if (storeHash) redirect.searchParams.set('context', `store/${storeHash}`);

  const channelId = typeof session.channel_id === 'number' ? session.channel_id : Number(session.channel_id);
  if (channelId && !Number.isNaN(channelId)) redirect.searchParams.set('channel', String(channelId));

  return redirect;
}

/** Registers Canvas V2 BigCommerce auth lifecycle routes. */
export function registerAuthRoutes(app: Hono) {
  app.get('/api/auth', async (context) => {
    try {
      const { encodePayload, getAppOrigin, getBCAuth, setSession } = await import('@/lib/auth');
      const session = await getBCAuth(queryParams(context.req.raw));
      const encodedSession = encodePayload(session);

      await setSession(session);
      const redirect = new URL('/', getAppOrigin());
      const storeHash = getStoreHashFromAuthSession(session);
      if (storeHash) redirect.searchParams.set('context', `store/${storeHash}`);

      return redirectResponse(redirect, encodedSession);
    } catch (error) {
      return errorResponse(context, error);
    }
  });

  app.get('/api/load', async (context) => {
    try {
      const { encodePayload, getAppOrigin, getBCVerify, setSession } = await import('@/lib/auth');
      const session = await getBCVerify(queryParams(context.req.raw));
      const encodedSession = encodePayload(session);

      await setSession(session);
      const storeHash = getStoreHashFromAuthSession(session);
      if (storeHash) await getOrCreateCanvasPlan(storeHash).catch(() => {});

      return redirectResponse(buildLoadRedirect(getAppOrigin(), session), encodedSession);
    } catch (error) {
      return errorResponse(context, error);
    }
  });

  app.get('/api/uninstall', async (context) => {
    try {
      const { getBCVerify, removeDataStore } = await import('@/lib/auth');
      const session = await getBCVerify(queryParams(context.req.raw));
      await removeDataStore(session);

      return emptyResponse(200, createClearSessionCookieHeader());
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
