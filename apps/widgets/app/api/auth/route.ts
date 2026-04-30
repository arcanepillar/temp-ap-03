import { type NextRequest, NextResponse } from 'next/server';
import { encodePayload, getAppOrigin, getBCAuth, setSession } from '@/lib/auth';
import { errorResponse } from '@/lib/http';
import { setSessionCookie } from '@/lib/security';
import type { SessionProps } from '@/types';

const getStoreHash = (session: SessionProps) => {
    const contextString = session.context ?? session.sub ?? '';
    return contextString.split('/')[1] || '';
};

const buildRedirectUrl = (storeHash: string) => {
    const url = new URL('/', getAppOrigin());
    if (storeHash) {
        url.searchParams.set('context', `store/${storeHash}`);
    }
    return url;
};

/**
 * Handles the BigCommerce install callback: exchanges the query for a store session,
 * persists the server-side records, then redirects into the embedded app with our
 * signed cookie/session context established.
 */
export async function GET(request: NextRequest) {
    try {
        const query = Object.fromEntries(request.nextUrl.searchParams.entries());
        const session = await getBCAuth(query);
        const encodedContext = encodePayload(session);

        await setSession(session);
        const response = NextResponse.redirect(buildRedirectUrl(getStoreHash(session)), 302);

        setSessionCookie(response, encodedContext);
        return response;
    } catch (error) {
        return errorResponse(error);
    }
}
