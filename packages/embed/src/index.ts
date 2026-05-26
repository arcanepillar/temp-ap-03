/**
 * @module @arcane/embed
 * Next.js-specific helpers for BigCommerce embedded app session and proxy logic.
 *
 * This module extends `@arcane/embed/core` with Next.js `NextResponse` cookie
 * APIs and a `createEmbeddedAppProxy` factory for use in `proxy.ts` files.
 *
 * Do not use `middleware.ts` for embed gating — use `proxy.ts` instead.
 * See `knowledge/bigcommerce/embed-security.md` for the full rationale.
 */
import { NextResponse, type NextResponse as NextResponseType } from 'next/server';
import type { NextRequest } from 'next/server';
import {
  APP_SESSION_COOKIE,
  LAUNCH_REQUIRED_PATH,
  getSessionCookieOptions,
  isEmbeddedAppRequest,
  shouldRedirectToLaunchRequired,
} from './core';

export * from './core';

/**
 * Sets the app session cookie on a `NextResponse` using the structured cookie API.
 *
 * Prefer this over the header-string approach in Next.js route handlers because
 * `NextResponse.cookies.set` correctly handles cookie serialisation including
 * the `Partitioned` attribute.
 */
export const setSessionCookie = (
  response: NextResponseType,
  value: string,
  cookieName = APP_SESSION_COOKIE,
) => {
  response.cookies.set(cookieName, value, getSessionCookieOptions());
};

/**
 * Clears the app session cookie on a `NextResponse`.
 *
 * Sets `Max-Age=0` so the browser deletes the cookie on receipt.
 * Used in the logout and uninstall route handlers.
 */
export const clearSessionCookie = (
  response: NextResponseType,
  cookieName = APP_SESSION_COOKIE,
) => {
  response.cookies.set(cookieName, '', {
    ...getSessionCookieOptions(),
    maxAge: 0,
  });
};

/** Options for {@link createEmbeddedAppProxy}. All fields default to package-level constants. */
export interface EmbeddedAppProxyOptions {
  isEmbeddedRequest?: (request: NextRequest) => boolean;
  launchRequiredPath?: string;
  sessionCookieName?: string;
}

/**
 * Creates a Next.js proxy function for use in `proxy.ts`.
 *
 * The returned `proxy` function intercepts every incoming request and redirects
 * to `launchRequiredPath` when the session is missing, expired, or the request
 * is not embedded in the BC admin iframe. All other requests pass through with
 * `NextResponse.next()`.
 *
 * This is the primary embed security gate. It must run for every HTML page
 * route — include it in the proxy chain, not in `middleware.ts`, to avoid
 * running it on API routes, static assets, and Next.js internals.
 *
 * @example
 * // proxy.ts
 * export const proxy = createEmbeddedAppProxy();
 */
export function createEmbeddedAppProxy({
  isEmbeddedRequest = isEmbeddedAppRequest,
  launchRequiredPath = LAUNCH_REQUIRED_PATH,
  sessionCookieName = APP_SESSION_COOKIE,
}: EmbeddedAppProxyOptions = {}) {
  return function proxy(request: NextRequest) {
    if (shouldRedirectToLaunchRequired(request, {
      // Wrap in a type cast because `NextRequest` is a superset of `RequestLike`.
      isEmbeddedRequest: (entryRequest) => isEmbeddedRequest(entryRequest as NextRequest),
      launchRequiredPath,
      sessionCookieName,
    })) {
      return NextResponse.redirect(new URL(launchRequiredPath, request.url));
    }

    return NextResponse.next();
  };
}
