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

export async function logoutUser(session: SessionContextProps) {
    await auth.logoutUser(session);
}
