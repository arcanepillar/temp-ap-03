/**
 * @module @arcane/bigcommerce-auth
 * BigCommerce OAuth and signed-payload authentication helpers.
 *
 * This module handles the three auth entry points for a BigCommerce embedded app:
 * 1. OAuth install callback — exchanges a code for an access token via {@link getBCAuth}.
 * 2. Signed-payload launch — verifies the JWT on every app open via {@link getBCVerify}.
 * 3. Session cookie — issues and validates a short-lived JWT stored in a browser cookie.
 *
 * The DB adapter pattern (`BigCommerceAuthDbAdapter`) decouples this module from any
 * specific ORM. Each app provides its own adapter (Prisma, KV, etc.).
 *
 * Access tokens are never stored here — callers are expected to encrypt them with
 * `@arcane/bigcommerce-auth/encryption` before persisting to the database.
 */
import jwt from 'jsonwebtoken';
import type { NextRequest } from 'next/server';
import BigCommerce from 'node-bigcommerce';
import { createAuthHttpError } from './http';

export { createAuthHttpError, BigCommerceAuthError } from './http';
export { decryptAccessToken, encryptAccessToken } from './encryption';

/** Raw URL query parameters from Next.js route handlers or the `node-bigcommerce` callback. */
export type QueryParams = Record<string, string | string[] | undefined>;

/** Minimal BigCommerce user identity as returned in signed payloads and OAuth sessions. */
export interface BigCommerceUser {
  email?: string;
  id: number | string;
  username?: string;
}

/**
 * The raw session object returned by `node-bigcommerce` after OAuth or JWT verification.
 * `context` is of the form `stores/<storeHash>`; `sub` is the same for JWT payloads.
 */
export interface BigCommerceSessionProps<TUser extends BigCommerceUser = BigCommerceUser> {
  access_token?: string;
  account_uuid?: string;
  context?: string;
  owner?: TUser;
  scope?: string;
  sub?: string;
  user: TUser;
}

/**
 * Normalised session context used by app route handlers after cookie validation.
 * `accessToken` is `null` when the store record exists but no token is persisted yet
 * (i.e. the record was created by a webhook before the first OAuth install).
 */
export interface SessionContextProps<TUser extends BigCommerceUser = BigCommerceUser> {
  accessToken: string | null;
  storeHash: string;
  user: TUser;
}

/** Internal JWT payload issued by {@link encodePayload} and verified by {@link decodePayload}. */
interface EncodedSessionPayload<TUser extends BigCommerceUser = BigCommerceUser> {
  context: string;
  owner?: TUser;
  user: TUser;
}

/** Optional override for BigCommerce API and login endpoints (used in sandbox/staging environments). */
export interface ApiConfig {
  apiUrl?: string;
  loginUrl?: string;
}

/**
 * Database adapter that auth operations delegate to.
 *
 * Each app implements this with its own ORM/storage layer. The interface is
 * deliberately minimal — only the fields needed for auth are required.
 */
export interface BigCommerceAuthDbAdapter<
  TUser extends BigCommerceUser = BigCommerceUser,
  TSession extends BigCommerceSessionProps<TUser> = BigCommerceSessionProps<TUser>,
> {
  deleteUser(session: TSession): Promise<unknown>;
  getStoreToken(storeHash: string): Promise<string | null>;
  hasStoreUser(storeHash: string, userId: string): Promise<boolean> | boolean;
  revokeStore(session: TSession): Promise<unknown>;
  setStore(session: TSession): Promise<unknown>;
  setStoreUser(session: TSession): Promise<unknown>;
  setUser(session: TSession): Promise<unknown>;
}

/** Options required to create a BigCommerce auth instance via {@link createBigCommerceAuth}. */
export interface BigCommerceAuthOptions<
  TUser extends BigCommerceUser = BigCommerceUser,
  TSession extends BigCommerceSessionProps<TUser> = BigCommerceSessionProps<TUser>,
> {
  db: BigCommerceAuthDbAdapter<TUser, TSession>;
  env?: NodeJS.ProcessEnv;
  sessionCookieName: string;
}

/**
 * Reads a required environment variable and throws if it is absent.
 * Called at `createBigCommerceAuth` time (not per-request) so misconfigured
 * deployments fail fast on startup rather than at runtime.
 */
const getRequiredEnv = (
  env: NodeJS.ProcessEnv,
  name: string,
  value = env[name],
) => {
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
};

/**
 * Creates the full BigCommerce auth helper object for an embedded app.
 *
 * Reads required env vars (CLIENT_ID, CLIENT_SECRET, AUTH_CALLBACK, JWT_KEY) at
 * creation time. The returned object is typically created once per server start
 * and shared across route handlers.
 *
 * @param options.db               - App-specific DB adapter for user/store/session storage.
 * @param options.env              - Process environment override (useful for testing).
 * @param options.sessionCookieName - Name of the session cookie set after OAuth.
 */
export function createBigCommerceAuth<
  TUser extends BigCommerceUser = BigCommerceUser,
  TSession extends BigCommerceSessionProps<TUser> = BigCommerceSessionProps<TUser>,
>({ db, env = process.env, sessionCookieName }: BigCommerceAuthOptions<TUser, TSession>) {
  const clientId = getRequiredEnv(env, 'CLIENT_ID');
  const clientSecret = getRequiredEnv(env, 'CLIENT_SECRET');
  const authCallback = getRequiredEnv(env, 'AUTH_CALLBACK');
  const jwtKey = getRequiredEnv(env, 'JWT_KEY');
  const appOrigin = new URL(authCallback).origin;

  const apiConfig: ApiConfig = {};
  if (env.API_URL && env.LOGIN_URL) {
    apiConfig.apiUrl = env.API_URL;
    apiConfig.loginUrl = env.LOGIN_URL;
  }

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

  const bigcommerceSigned = new BigCommerce({
    secret: clientSecret,
    responseType: 'json',
  });

  /**
   * Creates a per-request BigCommerce API client authenticated with the given
   * store's access token. Used inside route handlers after session validation.
   */
  function bigcommerceClient(accessToken: string, storeHash: string, apiVersion = 'v3') {
    return new BigCommerce({
      clientId,
      accessToken,
      storeHash,
      responseType: 'json',
      apiVersion,
      ...apiConfig,
    });
  }

  /** Returns the app's public origin URL (derived from AUTH_CALLBACK). */
  function getAppOrigin() {
    return appOrigin;
  }

  /**
   * Exchanges an OAuth authorization code for a store access token.
   * Called from the `GET /api/auth` route after BigCommerce redirects back.
   */
  function getBCAuth(query: QueryParams) {
    return bigcommerce.authorize(query as Record<string, string | string[]>) as Promise<TSession>;
  }

  /**
   * Verifies the signed JWT in the BigCommerce app launch request.
   * Called on every app open — the JWT is short-lived and tied to the store and user.
   */
  function getBCVerify({ signed_payload_jwt }: QueryParams) {
    if (typeof signed_payload_jwt !== 'string') {
      throw createAuthHttpError(400, 'signed_payload_jwt is required.');
    }

    return bigcommerceSigned.verifyJWT(signed_payload_jwt) as TSession;
  }

  /**
   * Persists all three records required for a valid install:
   * the user, the store, and the store↔user association.
   * Called after a successful OAuth exchange.
   */
  async function setSession(session: TSession) {
    await Promise.all([db.setUser(session), db.setStore(session)]);
    await db.setStoreUser(session);
  }

  /**
   * Decodes and validates an encoded session cookie value.
   *
   * Throws 401 if the cookie is missing, expired, or the user is no longer
   * associated with the store (e.g. after an uninstall).
   */
  async function getSessionFromCookieValue(
    encodedContext: string | null | undefined,
  ): Promise<SessionContextProps<TUser>> {
    if (!encodedContext) {
      throw createAuthHttpError(401, 'Missing app session.');
    }

    const { context: storeHash, user } = decodePayload(encodedContext);

    if (!storeHash || !user?.id) {
      throw createAuthHttpError(401, 'Invalid app session.');
    }

    const hasUser = await db.hasStoreUser(storeHash, String(user.id));

    if (!hasUser) {
      throw createAuthHttpError(401, 'User is not available.');
    }

    const accessToken = await db.getStoreToken(storeHash);

    return { accessToken, storeHash, user };
  }

  /**
   * Extracts and validates the session from an incoming request.
   *
   * Resolution order:
   * 1. Structured `cookies` API (Next.js `NextRequest`).
   * 2. Manual `Cookie` header parsing — needed for plain Web API `Request` objects.
   * 3. `signed_payload_jwt` query parameter — BC passes this on every iframe load.
   *    Used as a fallback when the cookie is absent due to CHIPS race conditions
   *    (cookie not yet committed after the `/api/load` redirect) or browser quirks
   *    (Safari CHIPS support, merchant direct-open). The JWT is verified with the
   *    same HMAC-SHA256 path used by `getBCVerify` in `/api/load`.
   */
  async function getSessionFromRequest(request: {
    cookies?: { get(name: string): { value?: string } | string | undefined };
    headers?: Headers;
    url?: string;
  }): Promise<SessionContextProps<TUser>> {
    const cookieValue = request.cookies?.get(sessionCookieName);
    const encodedContext = typeof cookieValue === 'string' ? cookieValue : cookieValue?.value;

    if (encodedContext) {
      return getSessionFromCookieValue(encodedContext);
    }

    const cookieHeader = request.headers?.get('cookie');
    const prefix = `${sessionCookieName}=`;
    const cookieFromHeader = cookieHeader
      ?.split(';')
      .map((cookie) => cookie.trim())
      .find((cookie) => cookie.startsWith(prefix))
      ?.slice(prefix.length);

    if (cookieFromHeader) {
      return getSessionFromCookieValue(decodeURIComponent(cookieFromHeader));
    }

    // Fall back to signed_payload_jwt query param — BC sends this on every iframe load.
    // This covers the race where the cookie from /api/load has not yet been committed
    // by the browser before the first API call fires.
    if (request.url) {
      const signedJwt = new URL(request.url).searchParams.get('signed_payload_jwt');
      if (signedJwt) {
        const session = getBCVerify({ signed_payload_jwt: signedJwt }) as BigCommerceSessionProps<TUser>;
        const contextString = String(session.context ?? session.sub ?? '');
        const storeHash = contextString.split('/')[1] || '';
        const user = session.user;
        if (storeHash && user?.id) {
          const hasUser = await db.hasStoreUser(storeHash, String(user.id));
          if (hasUser) {
            const accessToken = await db.getStoreToken(storeHash);
            return { accessToken, storeHash, user };
          }
        }
      }
    }

    return getSessionFromCookieValue(undefined);
  }

  /**
   * Next.js-typed convenience wrapper around {@link getSessionFromRequest}.
   * Use this in `app/` route handlers where the request is `NextRequest`.
   */
  async function getSession(request: NextRequest): Promise<SessionContextProps<TUser>> {
    return getSessionFromRequest(request);
  }

  /**
   * Encodes user+store identity into a signed JWT for storage in a session cookie.
   *
   * Strips the raw BC token from the payload — only identity fields are encoded.
   * The store hash is extracted from `context` (`stores/<hash>`) or `sub`.
   */
  function encodePayload({ user, owner, ...session }: TSession) {
    const contextString = String(session?.context ?? session?.sub ?? '');
    const context = contextString.split('/')[1] || '';

    return jwt.sign({ context, user, owner }, jwtKey, { expiresIn: '24h' });
  }

  /**
   * Verifies and decodes the session JWT.
   * Throws 401 if the JWT is expired, tampered, or otherwise invalid.
   */
  function decodePayload(encodedContext: string) {
    let decoded: jwt.JwtPayload | string;

    try {
      decoded = jwt.verify(encodedContext, jwtKey);
    } catch {
      throw createAuthHttpError(401, 'Invalid app session.');
    }

    if (typeof decoded === 'string') {
      throw createAuthHttpError(401, 'Invalid app session.');
    }

    return decoded as EncodedSessionPayload<TUser>;
  }

  /** Revokes all data for a store (called on the `/uninstall` webhook). */
  async function removeDataStore(session: TSession) {
    await db.revokeStore(session);
  }

  /** Removes a single user's data (called on the `/remove-user` webhook). */
  async function removeUserData(session: TSession) {
    await db.deleteUser(session);
  }

  /**
   * Clears the user record for a specific store.
   * Called when a user explicitly signs out of the embedded app.
   */
  async function logoutUser({ storeHash, user }: SessionContextProps<TUser>) {
    const session = { context: `store/${storeHash}`, user } as TSession;
    await db.deleteUser(session);
  }

  return {
    bigcommerceClient,
    decodePayload,
    encodePayload,
    getAppOrigin,
    getBCAuth,
    getBCVerify,
    getSession,
    getSessionFromCookieValue,
    getSessionFromRequest,
    logoutUser,
    removeDataStore,
    removeUserData,
    setSession,
  };
}
