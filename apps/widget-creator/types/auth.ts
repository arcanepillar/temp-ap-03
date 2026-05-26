/**
 * @module types/auth
 *
 * Authentication and session type definitions for the Widget Creator app. These types
 * mirror the shape of BigCommerce OAuth JWT payloads and session cookie contents.
 */

/** BC user identity included in install, load, and remove-user OAuth callbacks. */
export interface User {
    email: string;
    id: number;
    username?: string;
}

/**
 * Decoded OAuth JWT payload from BC. Present on install (`access_token`, `scope`),
 * load (`url`), and verify callbacks. The `context` field is the canonical session key —
 * formatted as `"store/<storeHash>"` for store-scoped sessions.
 */
export interface SessionProps {
    access_token?: string;
    account_uuid?: string;
    context: string;
    owner?: User;
    scope?: string;
    store_hash?: string;
    sub?: string;
    timestamp?: number;
    url?: string;
    user: User;
}

/**
 * Normalized server-side session context extracted from the session cookie.
 * Used by API route handlers to access the store hash and BC access token
 * without re-parsing the raw JWT on every request.
 */
export interface SessionContextProps {
    accessToken: string | null;
    storeHash: string;
    user: User;
}

/** Raw query parameter map from BC OAuth callback URLs. Values may be arrays for multi-value params. */
export interface QueryParams {
    [key: string]: string | string[];
}

/** Optional server-side config injected into the HTML shell for client-side consumption. */
export interface ApiConfig {
    apiUrl?: string;
    loginUrl?: string;
}
