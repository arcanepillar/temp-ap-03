import { type NextRequest, NextResponse } from 'next/server';
import { getBCVerify, removeDataStore } from '@/lib/auth';
import { errorResponse } from '@/lib/http';

/**
 * BigCommerce uninstall callback. Access is revoked and user memberships are cleared,
 * but durable plan/billing state is retained so reinstalls preserve quota history.
 */
export async function GET(request: NextRequest) {
    try {
        const query = Object.fromEntries(request.nextUrl.searchParams.entries());
        const session = await getBCVerify(query);

        await removeDataStore(session);
        return new NextResponse(null, { status: 200 });
    } catch (error) {
        return errorResponse(error);
    }
}
