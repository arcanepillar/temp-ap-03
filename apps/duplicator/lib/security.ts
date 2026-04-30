import { type NextRequest, type NextResponse } from 'next/server';

export const APP_SESSION_COOKIE = 'bc_app_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24;

/**
 * `AUTH_CALLBACK` is the source of truth for whether the app is running behind HTTPS.
 * Embedded cookies require `SameSite=None`, which in turn requires `secure=true` in
 * production-like environments.
 */
const isSecureCookieOrigin = () => {
    try {
        return new URL(process.env.AUTH_CALLBACK ?? '').protocol === 'https:';
    } catch {
        return process.env.NODE_ENV !== 'development';
    }
};

/**
 * Centralizes the embedded-app cookie shape so install/load/logout all mutate the
 * exact same partitioned cookie contract.
 */
export const getSessionCookieOptions = () => ({
    httpOnly: true,
    maxAge: SESSION_MAX_AGE_SECONDS,
    partitioned: true,
    path: '/',
    priority: 'high' as const,
    sameSite: 'none' as const,
    secure: isSecureCookieOrigin(),
});

const getAppOriginFromEnv = () => {
    try {
        return new URL(process.env.AUTH_CALLBACK ?? '').origin;
    } catch {
        return null;
    }
};

/**
 * Persists the signed app session in a cookie that can survive third-party iframe
 * contexts inside BigCommerce admin.
 */
export const setSessionCookie = (response: NextResponse, value: string) => {
    response.cookies.set(APP_SESSION_COOKIE, value, getSessionCookieOptions());
};

/**
 * Clears the app session without changing the rest of the cookie attributes, which
 * avoids browsers treating logout as a different cookie record.
 */
export const clearSessionCookie = (response: NextResponse) => {
    response.cookies.set(APP_SESSION_COOKIE, '', {
        ...getSessionCookieOptions(),
        maxAge: 0,
    });
};

const hasBigCommerceReferer = (request: NextRequest) => {
    
    const referer = request.headers.get('referer');

    if (!referer) {
        return false;
    }

    try {
        const hostname = new URL(referer).hostname.toLowerCase();

        return (
            hostname === 'admin.bigcommerce.com' ||
            hostname.endsWith('.bigcommerce.com') ||
            hostname.endsWith('.mybigcommerce.com')
        );
    } catch {
        return false;
    }
};

/**
 * Proxy uses this to reject obvious standalone (non-embedded) launches before the
 * UI renders. API routes do not rely on this for authorization.
 *
 * Enforcement is opt-in via ENFORCE_EMBED_CHECK=true. Without it the check is
 * bypassed, which is useful during development or while embed heuristics are being
 * stabilized. When enabled, the request must arrive inside an iframe context or
 * carry a BigCommerce referer to be allowed through.
 */
export const isEmbeddedAppRequest = (request: NextRequest) => {
    if (process.env.ENFORCE_EMBED_CHECK !== 'true') {
        return true;
    }

    const destination = request.headers.get('sec-fetch-dest');

    if (destination === 'iframe' || destination === 'nested-document') {
        return true;
    }

    return hasBigCommerceReferer(request);
};

/**
 * CSRF-sensitive routes accept requests only from the configured app origin. Origin
 * is preferred when present; referer is a fallback for browser flows that omit it.
 */
export const hasTrustedAppOrigin = (request: NextRequest) => {
    const appOrigin = getAppOriginFromEnv();

    if (!appOrigin) {
        return false;
    }

    const origin = request.headers.get('origin');

    if (origin === appOrigin) {
        return true;
    }

    const referer = request.headers.get('referer');

    if (!referer) {
        return false;
    }

    try {
        return new URL(referer).origin === appOrigin;
    } catch {
        return false;
    }
};
