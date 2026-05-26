/**
 * Default session cookie name shared across all BigCommerce embedded apps in this monorepo.
 * Changing this value invalidates all existing session cookies.
 */
export const APP_SESSION_COOKIE = 'bc_app_session';

/**
 * Session cookie lifetime in seconds (24 hours).
 * Matches the JWT expiry set in `@arcane/bigcommerce-auth` so the cookie and
 * its payload expire at the same time.
 */
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24;

/**
 * The path that users without a valid embedded session are redirected to.
 * The page at this path instructs merchants to open the app from the BC admin.
 */
export const LAUNCH_REQUIRED_PATH = '/launch-required';

type SameSite = 'lax' | 'none' | 'strict';

/**
 * Cookie attributes for the session cookie.
 *
 * `partitioned` enables CHIPS (Cookies Having Independent Partitioned State),
 * required for third-party cookies inside cross-site iframes (i.e. the BC admin).
 * `sameSite: 'none'` is required for the same reason — session cookies must be
 * sent even when the iframe origin differs from the top-level BC admin origin.
 */
export type SessionCookieOptions = {
  httpOnly: boolean;
  maxAge: number;
  partitioned: boolean;
  path: string;
  priority: 'high' | 'low' | 'medium';
  sameSite: SameSite;
  secure: boolean;
};

/** Minimal request shape accepted by embed security helpers. */
export type RequestLike = {
  headers: Headers;
  method: string;
  url: string;
};

/**
 * Returns `true` when the app is deployed on HTTPS.
 *
 * `Secure` must be set on the session cookie when `SameSite=None` is used —
 * browsers reject `SameSite=None` cookies that are not also `Secure`.
 * Falls back to checking `NODE_ENV` when `AUTH_CALLBACK` is missing or unparseable.
 */
export const isSecureCookieOrigin = (authCallback = process.env.AUTH_CALLBACK) => {
  try {
    return new URL(authCallback ?? '').protocol === 'https:';
  } catch {
    return process.env.NODE_ENV !== 'development';
  }
};

/**
 * Returns the cookie attributes for the app session cookie.
 *
 * `SameSite=None; Secure; Partitioned` is the combination required for cookies
 * that must be sent inside a cross-site iframe (the BigCommerce admin embed).
 * These values are intentionally strict — do not relax them without understanding
 * the browser security model for embedded third-party contexts.
 */
export const getSessionCookieOptions = (authCallback = process.env.AUTH_CALLBACK): SessionCookieOptions => ({
  httpOnly: true,
  maxAge: SESSION_MAX_AGE_SECONDS,
  partitioned: true,
  path: '/',
  priority: 'high',
  sameSite: 'none',
  secure: isSecureCookieOrigin(authCallback),
});

/** URL-encodes a cookie value to prevent special characters from breaking the header. */
const encodeCookieValue = (value: string) => encodeURIComponent(value);

/**
 * Serialises a cookie name/value pair with the given options to a `Set-Cookie` header string.
 *
 * Attributes are title-cased where required by the cookie spec (SameSite, Priority).
 * `Partitioned` is appended last because some older cookie parsers may not recognise it
 * and placing it last minimises breakage if ignored.
 */
export const serializeCookie = (
  name: string,
  value: string,
  options: SessionCookieOptions,
) => {
  const parts = [
    `${name}=${encodeCookieValue(value)}`,
    `Max-Age=${options.maxAge}`,
    `Path=${options.path}`,
    `SameSite=${options.sameSite[0].toUpperCase()}${options.sameSite.slice(1)}`,
    `Priority=${options.priority[0].toUpperCase()}${options.priority.slice(1)}`,
  ];

  if (options.httpOnly) parts.push('HttpOnly');
  if (options.secure) parts.push('Secure');
  if (options.partitioned) parts.push('Partitioned');

  return parts.join('; ');
};

/**
 * Returns a `Set-Cookie` header string that sets the app session cookie.
 *
 * Use this in plain HTTP responses (e.g. Hono, edge functions) where the
 * framework does not provide a structured cookie API.
 */
export const createSessionCookieHeader = (
  value: string,
  cookieName = APP_SESSION_COOKIE,
  authCallback = process.env.AUTH_CALLBACK,
) => serializeCookie(cookieName, value, getSessionCookieOptions(authCallback));

/**
 * Returns a `Set-Cookie` header string that clears the app session cookie.
 *
 * Sets `Max-Age=0` which instructs the browser to delete the cookie immediately.
 */
export const createClearSessionCookieHeader = (
  cookieName = APP_SESSION_COOKIE,
  authCallback = process.env.AUTH_CALLBACK,
) => serializeCookie(cookieName, '', {
  ...getSessionCookieOptions(authCallback),
  maxAge: 0,
});

/**
 * Extracts and decodes a named cookie from a raw `Cookie` header string.
 *
 * Returns `undefined` when the cookie is absent. Attempts `decodeURIComponent`
 * and falls back to the raw value if the encoded value is malformed — this
 * prevents an exception from breaking session validation on a corrupt cookie.
 */
export const getCookieValue = (cookieHeader: string | null | undefined, cookieName: string) => {
  if (!cookieHeader) {
    return undefined;
  }

  const prefix = `${cookieName}=`;
  const part = cookieHeader
    .split(';')
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(prefix));

  if (!part) {
    return undefined;
  }

  const value = part.slice(prefix.length);

  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

/**
 * Returns the app's public origin URL derived from the `AUTH_CALLBACK` env var.
 *
 * Used to validate `Origin` and `Referer` request headers for CSRF protection.
 * Returns `null` if the env var is absent or not a valid URL.
 */
export const getAppOriginFromEnv = (authCallback = process.env.AUTH_CALLBACK) => {
  try {
    return new URL(authCallback ?? '').origin;
  } catch {
    return null;
  }
};

/**
 * Returns `true` when the `Referer` header points to a BigCommerce admin domain.
 *
 * Checks for `admin.bigcommerce.com`, any `*.bigcommerce.com` subdomain, and
 * `*.mybigcommerce.com` (used by some BC sandbox/staging environments).
 */
const hasBigCommerceReferer = (request: Pick<RequestLike, 'headers'>) => {
  const referer = request.headers.get('referer');

  if (!referer) {
    return false;
  }

  try {
    const hostname = new URL(referer).hostname.toLowerCase();

    return (
      hostname === 'admin.bigcommerce.com' ||
      hostname.endsWith('.bigcommerce.com') ||
      hostname.endsWith('.mybigcommerce.com')
    );
  } catch {
    return false;
  }
};

/**
 * Returns `true` when the request appears to originate from inside the BC admin iframe.
 *
 * When `ENFORCE_EMBED_CHECK` is not `'true'`, this always returns `true` — useful
 * in local development where requests are not actually embedded.
 *
 * The `sec-fetch-dest` header is the most reliable signal: browsers set it to
 * `'iframe'` or `'nested-document'` for navigation inside an iframe. Falls back
 * to the BC Referer check for cases where the header is absent (e.g. redirects).
 */
export const isEmbeddedAppRequest = (request: Pick<RequestLike, 'headers'>) => {
  if (process.env.ENFORCE_EMBED_CHECK !== 'true') {
    return true;
  }

  const destination = request.headers.get('sec-fetch-dest');

  if (destination === 'iframe' || destination === 'nested-document') {
    return true;
  }

  return hasBigCommerceReferer(request);
};

/**
 * Returns `true` when the request has an `Origin` or `Referer` matching the app's own origin.
 *
 * Used to validate that AJAX requests from the embedded app frontend are
 * coming from the expected app origin rather than a third-party page.
 * Returns `false` when `AUTH_CALLBACK` is not configured (fail-safe).
 */
export const hasTrustedAppOrigin = (request: Pick<RequestLike, 'headers'>) => {
  const appOrigin = getAppOriginFromEnv();

  if (!appOrigin) {
    return false;
  }

  const origin = request.headers.get('origin');

  if (origin === appOrigin) {
    return true;
  }

  const referer = request.headers.get('referer');

  if (!referer) {
    return false;
  }

  try {
    return new URL(referer).origin === appOrigin;
  } catch {
    return false;
  }
};

/**
 * Returns `true` when the request's `Accept` header indicates an HTML document response is expected.
 *
 * Used to distinguish full-page navigations (which need session checks and potential
 * redirects) from API/JSON requests (which should receive 401 responses instead).
 */
export const isHtmlDocumentRequest = (request: Pick<RequestLike, 'headers'>) =>
  request.headers.get('accept')?.includes('text/html') ?? false;

/**
 * Returns `true` if a JWT string is expired based on its `exp` claim.
 *
 * Decodes the payload segment without verifying the signature — this is intentional
 * since the goal is a fast client-side expiry check, not full verification.
 * Returns `true` on any parse error (malformed token → treat as expired).
 */
export const isTokenExpired = (token: string): boolean => {
  try {
    const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(base64)) as { exp?: unknown };

    return typeof payload.exp === 'number' && payload.exp < Math.floor(Date.now() / 1000);
  } catch {
    return true;
  }
};

/**
 * Options for the {@link shouldRedirectToLaunchRequired} decision function.
 * All fields default to the package-level constants so call sites only override what they need.
 */
export interface EmbeddedEntryDecisionOptions {
  isEmbeddedRequest?: (request: RequestLike) => boolean;
  launchRequiredPath?: string;
  sessionCookieName?: string;
}

/**
 * Decides whether the incoming request should be redirected to the launch-required page.
 *
 * Returns `true` when all of the following are true:
 * 1. The request is a GET for an HTML document (not an API call or non-GET).
 * 2. The current path is not already the launch-required path (prevents redirect loops).
 * 3. Either the session cookie is missing/expired OR the request does not appear
 *    to be embedded in the BC admin iframe.
 *
 * This is the core gate for the embedded app proxy — do not skip it for HTML routes.
 */
export const shouldRedirectToLaunchRequired = (
  request: RequestLike,
  {
    isEmbeddedRequest = isEmbeddedAppRequest,
    launchRequiredPath = LAUNCH_REQUIRED_PATH,
    sessionCookieName = APP_SESSION_COOKIE,
  }: EmbeddedEntryDecisionOptions = {},
) => {
  const { pathname } = new URL(request.url);

  if (
    pathname === launchRequiredPath ||
    request.method !== 'GET' ||
    !isHtmlDocumentRequest(request)
  ) {
    return false;
  }

  const tokenValue = getCookieValue(request.headers.get('cookie'), sessionCookieName);
  const hasValidSession = Boolean(tokenValue) && !isTokenExpired(tokenValue!);

  return !hasValidSession || !isEmbeddedRequest(request);
};
