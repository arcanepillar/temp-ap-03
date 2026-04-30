import { type NextRequest } from 'next/server';
import { getSession } from './auth';
import { createHttpError } from './http';

/**
 * Wraps getSession and enforces that only the configured admin store can access
 * admin API routes. ADMIN_STORE_HASH must match exactly — no fallback.
 */
export async function getAdminSession(request: NextRequest) {
    const session = await getSession(request);

    const adminStoreHash = process.env.ADMIN_STORE_HASH;
    if (!adminStoreHash) {
        throw createHttpError(503, 'Admin access is not configured.');
    }

    if (session.storeHash !== adminStoreHash) {
        throw createHttpError(403, 'Admin access required.');
    }

    return session;
}
