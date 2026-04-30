import { type NextRequest, NextResponse } from 'next/server';
import { getSession, logoutUser } from '@/lib/auth';
import { createHttpError, errorResponse } from '@/lib/http';
import { clearSessionCookie, hasTrustedAppOrigin } from '@/lib/security';

/**
 * Logout is a CSRF-sensitive mutation, so it checks the trusted app origin before
 * deleting the store/user link and clearing the iframe session cookie.
 */
export async function POST(request: NextRequest) {
    try {
        if (!hasTrustedAppOrigin(request)) {
            throw createHttpError(403, 'Forbidden');
        }

        const session = await getSession(request);

        await logoutUser(session);
        const response = new NextResponse(null, { status: 204 });

        clearSessionCookie(response);
        return response;
    } catch (error) {
        return errorResponse(error);
    }
}
