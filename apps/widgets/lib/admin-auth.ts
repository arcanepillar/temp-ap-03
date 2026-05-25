import { getSessionFromRequest } from './auth';
import { createHttpError } from './http-core';
import type { SessionContextProps } from '@/types';

/**
 * Wraps getSession and enforces that only the configured admin store can access
 * admin API routes. ADMIN_STORE_HASH must match exactly — no fallback.
 */
function assertAdminSession(session: SessionContextProps) {
    const adminStoreHash = process.env.ADMIN_STORE_HASH;
    if (!adminStoreHash) {
        throw createHttpError(503, 'Admin access is not configured.');
    }

    if (session.storeHash !== adminStoreHash) {
        throw createHttpError(403, 'Admin access required.');
    }

    return session;
}

export async function getAdminSessionFromRequest(request: Request) {
    return assertAdminSession(await getSessionFromRequest(request));
}

export async function getAdminSession(request: Request) {
    return assertAdminSession(await getSessionFromRequest(request));
}
