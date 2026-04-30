import { type NextRequest, NextResponse } from 'next/server';
import { getBCVerify, removeUserData } from '@/lib/auth';
import { errorResponse } from '@/lib/http';

/**
 * BigCommerce callback for removing a single user from the app without uninstalling the store.
 */
export async function GET(request: NextRequest) {
    try {
        const query = Object.fromEntries(request.nextUrl.searchParams.entries());
        const session = await getBCVerify(query);

        await removeUserData(session);
        return new NextResponse(null, { status: 200 });
    } catch (error) {
        return errorResponse(error);
    }
}
