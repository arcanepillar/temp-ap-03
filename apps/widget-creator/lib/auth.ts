/**
 * @module auth
 *
 * Configures the shared BigCommerce auth package for Widget Creator. The auth package
 * handles OAuth install/load/verify flows and session cookie encoding. App-specific
 * persistence logic (Prisma writes, encryption) lives in `lib/db.ts` which is passed
 * in as the `db` adapter so the shared package stays platform-agnostic.
 *
 * All exports are thin re-exports of the underlying auth package to maintain a
 * stable import surface for server route handlers.
 */
import { createBigCommerceAuth } from '@arcane/bigcommerce-auth';
import { APP_SESSION_COOKIE } from '@arcane/embed/core';
import type { SessionContextProps, SessionProps, User } from '@/types';
import db from './db';

/**
 * Compatibility wrapper around the shared BigCommerce auth package. App-specific
 * persistence stays in `lib/db.ts`; install/load/session behavior is shared.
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

/**
 * Clears the session data for the given user/store pair. Called from
 * the /api/logout route after the session cookie is cleared on the client.
 */
export async function logoutUser(session: SessionContextProps) {
    await auth.logoutUser(session);
}
