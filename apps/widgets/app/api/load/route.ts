import { type NextRequest, NextResponse } from 'next/server';
import { encodePayload, getAppOrigin, getBCVerify, setSession } from '@/lib/auth';
import { errorResponse } from '@/lib/http';
import { setSessionCookie } from '@/lib/security';
import { getOrCreatePlan } from '@/lib/db';
import type { SessionProps } from '@/types';

const getStoreHash = (session: SessionProps) => {
    const contextString = session.context ?? session.sub ?? '';
    return contextString.split('/')[1] || '';
};

const buildRedirectUrl = (url: string | undefined, storeHash: string) => {
    const appOrigin = getAppOrigin();
    const targetUrl = new URL(url ?? '/', appOrigin);
    const redirect = new URL(`${targetUrl.pathname}${targetUrl.search}${targetUrl.hash}`, appOrigin);
    if (storeHash) {
        redirect.searchParams.set('context', `store/${storeHash}`);
    }
    return redirect;
};

/**
 * Handles the BigCommerce app-load callback. This verifies the signed payload, refreshes
 * local session records, ensures a plan row exists, and redirects back into the embedded UI.
 */
export async function GET(request: NextRequest) {
    try {
        const query = Object.fromEntries(request.nextUrl.searchParams.entries());
        const session = await getBCVerify(query);
        const encodedContext = encodePayload(session);

        await setSession(session);
        const storeHash = getStoreHash(session);

        // Billing webhooks can lag behind the first launch, so materialize the free-plan row
        // opportunistically instead of requiring a separate bootstrap step.
        if (storeHash) {
            await getOrCreatePlan(storeHash).catch(() => { /* non-fatal */ });
        }

        const response = NextResponse.redirect(buildRedirectUrl(session.url, storeHash), 302);

        setSessionCookie(response, encodedContext);
        return response;
    } catch (error) {
        return errorResponse(error);
    }
}
