import * as jwt from 'jsonwebtoken';
import { type NextRequest } from 'next/server';
import BigCommerce from 'node-bigcommerce';
import { ApiConfig, QueryParams, SessionContextProps, SessionProps, User } from '@/types';
import db from './db';
import { createHttpError } from './http';
import { APP_SESSION_COOKIE } from './security';

const { API_URL, AUTH_CALLBACK, CLIENT_ID, CLIENT_SECRET, JWT_KEY, LOGIN_URL } = process.env;

interface EncodedSessionPayload {
    context: string;
    owner?: User;
    user: User;
}

/**
 * BigCommerce auth/session helpers used by install/load/webhook routes and every
 * server-side API call. Tokens stay server-only; the browser only sees our signed
 * store/user context cookie.
 */
const getRequiredEnv = (name: string, value: string | undefined) => {
    if (!value) {
        throw new Error(`Missing required environment variable: ${name}`);
    }

    return value;
};

const clientId = getRequiredEnv('CLIENT_ID', CLIENT_ID);
const clientSecret = getRequiredEnv('CLIENT_SECRET', CLIENT_SECRET);
const authCallback = getRequiredEnv('AUTH_CALLBACK', AUTH_CALLBACK);
const jwtKey = getRequiredEnv('JWT_KEY', JWT_KEY);
const appOrigin = new URL(authCallback).origin;

// Used for internal configuration; 3rd party apps may remove
const apiConfig: ApiConfig = {};
if (API_URL && LOGIN_URL) {
    apiConfig.apiUrl = API_URL;
    apiConfig.loginUrl = LOGIN_URL;
}

// Shared OAuth client for install/load and content API calls.
const bigcommerce = new BigCommerce({
    logLevel: 'info',
    clientId,
    secret: clientSecret,
    callback: authCallback,
    responseType: 'json',
    headers: { 'Accept-Encoding': '*' },
    apiVersion: 'v3',
    ...apiConfig,
});

// Signed-payload verification is a separate BC client because webhook/load requests
// do not have a store context or access token yet.
const bigcommerceSigned = new BigCommerce({
    secret: clientSecret,
    responseType: 'json',
});

/**
 * Creates a per-store BigCommerce client only after the request has been authorized
 * against our own session and database state.
 */
export function bigcommerceClient(accessToken: string, storeHash: string, apiVersion = 'v3') {
    return new BigCommerce({
        clientId,
        accessToken,
        storeHash,
        responseType: 'json',
        apiVersion,
        ...apiConfig,
    });
}

export function getAppOrigin() {
    return appOrigin;
}

/**
 * Completes the BigCommerce install callback and exchanges the query parameters for
 * the store-scoped session payload.
 */
export function getBCAuth(query: QueryParams) {
    return bigcommerce.authorize(query) as Promise<SessionProps>;
}

/**
 * Verifies BigCommerce signed payloads reused by app load, uninstall, remove-user,
 * and billing webhook flows.
 */
export function getBCVerify({ signed_payload_jwt }: QueryParams) {
    if (typeof signed_payload_jwt !== 'string') {
        throw createHttpError(400, 'signed_payload_jwt is required.');
    }

    return bigcommerceSigned.verifyJWT(signed_payload_jwt) as SessionProps;
}

/**
 * Upserts the user/store/store-user records in a single idempotent write phase so
 * repeated install/load callbacks converge on the same DB state.
 */
export async function setSession(session: SessionProps) {
    await Promise.all([db.setUser(session), db.setStore(session)]);
    await db.setStoreUser(session);
}

/**
 * API routes call this on every request. It verifies the signed cookie, confirms the
 * user is still linked to the store in Postgres, and only then reveals the BC token.
 */
export async function getSession(request: NextRequest) {
    const encodedContext = request.cookies.get(APP_SESSION_COOKIE)?.value;

    if (!encodedContext) {
        throw createHttpError(401, 'Missing app session.');
    }

    const { context: storeHash, user } = decodePayload(encodedContext);

    if (!storeHash || !user?.id) {
        throw createHttpError(401, 'Invalid app session.');
    }

    const hasUser = await db.hasStoreUser(storeHash, String(user?.id));

    // Uninstall/logout/remove-user webhooks can invalidate access after the cookie was issued.
    if (!hasUser) {
        throw createHttpError(401, 'User is not available.');
    }

    const accessToken = await db.getStoreToken(storeHash);

    return { accessToken, storeHash, user };
}

/**
 * Signs only the minimum store/user context the browser needs. Access tokens remain
 * in Postgres so a stolen cookie cannot call BigCommerce directly.
 */
export function encodePayload({ user, owner, ...session }: SessionProps) {
    const contextString = String(session?.context ?? session?.sub ?? '');
    const context = contextString.split('/')[1] || '';

    return jwt.sign({ context, user, owner }, jwtKey, { expiresIn: '24h' });
}

/**
 * Decodes the app session cookie and normalizes invalid JWT failures into a 401.
 */
export function decodePayload(encodedContext: string) {
    let decoded: jwt.JwtPayload | string;

    try {
        decoded = jwt.verify(encodedContext, jwtKey);
    } catch {
        throw createHttpError(401, 'Invalid app session.');
    }

    if (typeof decoded === 'string') {
        throw createHttpError(401, 'Invalid app session.');
    }

    return decoded as EncodedSessionPayload;
}

/**
 * Uninstall revokes access without deleting the durable plan/billing history so
 * free-plan quotas and scheduled billing changes survive reinstalls.
 */
export async function removeDataStore(session: SessionProps) {
    await db.revokeStore(session);
}

/**
 * Removes the store/user join for the current user so subsequent cookie checks fail.
 */
export async function removeUserData(session: SessionProps) {
    await db.deleteUser(session);
}

/**
 * Logout is modeled as deleting the store/user join, which invalidates the cookie
 * the next time `getSession()` runs.
 */
export async function logoutUser({ storeHash, user }: SessionContextProps) {
    const session = { context: `store/${storeHash}`, user };
    await db.deleteUser(session);
}
