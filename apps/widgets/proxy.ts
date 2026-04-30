import { type NextRequest, NextResponse } from 'next/server';
import { APP_SESSION_COOKIE, isEmbeddedAppRequest } from './lib/security';

const LAUNCH_REQUIRED_PATH = '/launch-required';

const isHtmlDocumentRequest = (request: NextRequest) =>
    request.headers.get('accept')?.includes('text/html') ?? false;

/**
 * Proxy is intentionally a cheap HTML-entry gate. It only rejects obviously stale
 * sessions before the app shell renders; every API route still performs full JWT
 * verification in `getSession()`.
 */
const isTokenExpired = (token: string): boolean => {
    try {
        const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        const payload = JSON.parse(atob(base64));
        return typeof payload.exp === 'number' && payload.exp < Math.floor(Date.now() / 1000);
    } catch {
        return true;
    }
};

/**
 * Redirects standalone HTML requests into the "launch required" screen unless they
 * already carry an apparently valid embedded-app session. This is optimistic only;
 * API authorization remains server-enforced per request.
 */
export function proxy(request: NextRequest) {
    const { pathname } = request.nextUrl;

    if (
        pathname === LAUNCH_REQUIRED_PATH ||
        request.method !== 'GET' ||
        !isHtmlDocumentRequest(request)
    ) {
        return NextResponse.next();
    }

    const tokenValue = request.cookies.get(APP_SESSION_COOKIE)?.value;
    const hasValidSession = Boolean(tokenValue) && !isTokenExpired(tokenValue!);

    if (!hasValidSession || !isEmbeddedAppRequest(request)) {
        return NextResponse.redirect(new URL(LAUNCH_REQUIRED_PATH, request.url));
    }

    return NextResponse.next();
}

export const config = {
    matcher: ['/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)'],
};
