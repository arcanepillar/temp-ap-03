/**
 * @module security
 *
 * Re-exports embed security primitives from the shared @arcane/embed package.
 * These utilities enforce BigCommerce embedded app security constraints:
 *
 * - `isEmbeddedAppRequest` — detects whether a request arrived via the BC iframe
 *   (required for setting session cookies with the SameSite=None flag).
 * - `hasTrustedAppOrigin` — validates that the request Origin matches the app's
 *   own origin (used to gate logout and other sensitive endpoints against CSRF).
 * - `setSessionCookie` / `clearSessionCookie` — handle cookie creation/deletion
 *   with the correct SameSite, Secure, and HttpOnly attributes.
 * - `APP_SESSION_COOKIE` — the canonical cookie name shared across auth helpers.
 *
 * Do not use middleware.ts for embed gating — use proxy.ts or route-level guards.
 */
export {
    APP_SESSION_COOKIE,
    clearSessionCookie,
    getSessionCookieOptions,
    hasTrustedAppOrigin,
    isEmbeddedAppRequest,
    setSessionCookie,
} from '@arcane/embed';
