import { createBigCommerceAuth } from '@arcane/bigcommerce-auth';
import { APP_SESSION_COOKIE } from '@arcane/embed/core';
import type { SessionContextProps, SessionProps, User } from '@/types';
import db from './db';

/**
 * Compatibility wrapper around the shared BigCommerce auth package.
 * App-specific persistence stays in `lib/db.ts`; install/load/session
 * behaviour is shared via `@arcane/bigcommerce-auth`.
 *
 * The session cookie is named via APP_SESSION_COOKIE from `@arcane/embed`
 * so it stays consistent with the other embedded apps in the monorepo.
 */
const auth = createBigCommerceAuth<User, SessionProps>({
    db,
    sessionCookieName: APP_SESSION_COOKIE,
});

export const bigcommerceClient = auth.bigcommerceClient;
export const decodePayload = auth.decodePayload;
export const encodePayload = auth.encodePayload;
export const getAppOrigin = auth.getAppOrigin;
export const getBCAuth = auth.getBCAuth;
export const getBCVerify = auth.getBCVerify;
export const getSession = auth.getSession;
export const getSessionFromRequest = auth.getSessionFromRequest;
export const removeDataStore = auth.removeDataStore;
export const removeUserData = auth.removeUserData;
export const setSession = auth.setSession;

export async function logoutUser(session: SessionContextProps) {
    await auth.logoutUser(session);
}

/**
 * Returns the BC access token for a store, throwing a 401 if it's absent.
 * Used by routes that need to call the BC API on behalf of the store.
 *
 * The token is stored encrypted in Postgres and decrypted by the auth package.
 * It is never sent to the client — all BC API calls are server-side.
 */
export function getStoreToken(session: SessionContextProps): string {
    if (!session.accessToken) {
        throw Object.assign(new Error('Store access token not available. Please reinstall the app.'), { status: 401 });
    }
    return session.accessToken;
}
