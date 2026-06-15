# Cookieless Auth Initial Build Plan

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-06-13`

## Summary

The current Duplicator app is partially prepared for modern embedded-app cookie restrictions. It
uses `SameSite=None`, `Secure`, and `Partitioned` cookies through `@arcane/embed`, and API session
resolution can fall back to BigCommerce `signed_payload_jwt` when the cookie is missing.

That is not fully cookieless yet. The new app should not preserve that dependency. Authenticated
API calls should use an app-issued bearer session token that is derived from verified BigCommerce
signed launch payloads.

For the initial production build, cookies are not part of the auth model or acceptance criteria.
BigCommerce embedded apps must be able to launch and perform protected API calls without browser
cookies. Do not implement cookie fallback for this new app unless a later in-place migration
explicitly requires temporary compatibility.

## Current Auth Flow

### Install

1. BigCommerce calls `GET /api/auth`.
2. The app exchanges the OAuth code through `getBCAuth()`.
3. The app persists:
   - `User`
   - `Store`
   - `StoreUser`
4. `Store.accessToken` is encrypted before storage.
5. The app creates a signed app session JWT.
6. The app sets `bc_app_session`.
7. The app redirects to `/` with `context=store/<hash>`.
8. Platform install sync and welcome/CRM notifications run best-effort.

### Load

1. BigCommerce calls `GET /api/load?signed_payload_jwt=...`.
2. The app verifies the signed payload through `getBCVerify()`.
3. The app refreshes store/user membership.
4. The app materializes a `Plan` row.
5. The app records `page.loaded`.
6. The app sets a fresh `bc_app_session`.
7. The app redirects to the requested SPA route with `context=store/<hash>`.

### API request

1. Route calls `getSessionFromRequest(request)`.
2. Current resolver checks:
   - structured cookie API
   - raw `Cookie` header
   - `signed_payload_jwt` query parameter fallback
3. The app session JWT is verified.
4. `StoreUser` membership is checked.
5. The encrypted access token is loaded and decrypted.

## Current Cookie Posture

Cookie settings come from `@arcane/embed/core`:

- `HttpOnly`
- `SameSite=None`
- `Secure` when app origin is HTTPS
- `Partitioned`
- `Path=/`
- `Priority=High`
- max age 24 hours

This is the right cookie posture for CHIPS-compatible browsers, but it is still a browser-cookie
dependency. Safari and privacy-hardened browser modes can still behave differently.

## What Is Already Good

- BigCommerce access tokens never reach the browser.
- Session cookie contains store/user context only, not access token.
- Access token is encrypted at rest.
- App load is idempotent.
- Uninstall clears token and memberships without deleting durable billing records.
- API auth checks DB membership, not only token signature.
- `signed_payload_jwt` fallback exists for cookie race conditions.

## Remaining Cookie Dependencies

| Dependency | Why it matters |
| --- | --- |
| HTML entry gate checks `bc_app_session` | A valid BigCommerce launch can still be redirected if the cookie is absent after `/api/load` strips the signed payload. |
| Client fetches do not send bearer auth | Protected API routes generally rely on cookies after the initial page render. |
| Session token is not explicitly bootstrapped to JS | The React app has no first-class auth token other than the browser-managed cookie. |
| Logout clears cookie and removes membership | In a bearer model logout must also clear client-held session token state. |

## Target Cookieless Flow

The safest target model is:

```txt
BigCommerce signed launch JWT
  -> server verifies with CLIENT_SECRET
  -> server issues short-lived app session JWT
  -> browser stores app session in memory/sessionStorage
  -> browser sends Authorization: Bearer <app-session-jwt>
  -> server verifies app JWT and StoreUser membership
  -> server loads encrypted BC token
```

Cookies should not participate in the new app's production auth path.

Acceptance rule:

- All install/load/API/billing/product smoke tests must pass with cookies disabled.
- Cookie-auth counts should not exist for the initial build.
- A route that only works with cookies is not production-ready.

## App Session Token Shape

The app-issued token should include only:

- `storeHash`
- `user.id`
- optional `user.email` if needed for display, not authorization
- `iat`
- `exp`
- `sid` or `sessionVersion` if server-side revocation is added

Do not include:

- BigCommerce access token
- billing subscription ID
- merchant account UUID
- selected channels
- full BigCommerce payload
- signed BigCommerce JWT

Recommended TTL:

- 15 to 60 minutes for bearer-only sessions.
- Refresh on BigCommerce app load.
- Optionally add a refresh endpoint only if it can prove the request is still inside a valid embedded context.

## Bootstrap Options

### Option A: URL fragment

1. `/api/load` verifies `signed_payload_jwt`.
2. Server redirects to `/#app_session=<jwt>&context=store/<hash>`.
3. React reads the fragment on first mount.
4. React stores the token in memory or sessionStorage.
5. React removes the fragment from history.

Pros:

- Fragments are not sent to the server in HTTP requests.
- Easy to implement in an SPA.

Cons:

- Hono cannot see URL fragments. The HTML entry gate must not require a cookie before serving the
  SPA document, otherwise React never gets a chance to read the fragment.
- Token can be read by browser JS, so XSS protection becomes more important.

### Option B: Bootstrap HTML script

1. `/api/load` verifies `signed_payload_jwt`.
2. Server renders a minimal bootstrap page with token in a script assignment.
3. Script stores token and navigates to the SPA route.

Pros:

- Avoids token in browser history.
- Can be tightly scoped to load route.

Cons:

- Requires careful CSP and escaping.

### Option C: Signed payload forwarding

1. Keep `signed_payload_jwt` on the app route URL.
2. Client includes it on early API calls.
3. Server verifies it directly.

Pros:

- No app-issued client token needed for the first request.

Cons:

- BigCommerce launch payload is not designed as a long-lived API credential.
- Query strings leak more easily through logs, referrers, and history.
- Not recommended as the primary API auth model.

## Recommended Rebuild Choice

Use Option A or Option B with an app-issued session JWT. Treat bearer auth as the required session
mechanism. Do not keep partitioned cookie support in the initial build.

Preferred sequencing:

1. Add request ID middleware first so launch, auth, and protected actions are traceable from the
   first route.
2. Add bearer session parsing and issuance.
3. Update client fetchers to send bearer auth.
4. Make the HTML entry gate soft enough for no-cookie launches.
5. Add no-cookie browser smoke tests before launch.
6. Treat any route that still needs a cookie as a launch blocker.

If using Option A, the app must serve `index.html` without requiring the fragment to be visible on
the server. If using Option B, the bootstrap HTML must be tightly escaped, CSP-compatible, and
served only after BigCommerce signed payload verification.

## Required Server Changes

1. Add `Authorization: Bearer` parsing to `@arcane/bigcommerce-auth`.
2. Update `getSessionFromRequest()` resolution order:
   - bearer app session token
   - direct BigCommerce signed payload only for launch/bootstrap routes
3. Add a server helper to issue app session tokens from verified BigCommerce sessions.
4. Update `/api/load` to deliver the app session token to the SPA without requiring cookie persistence.
5. Update the Hono HTML entry gate:
   - allow `/api/load` verified launches
   - avoid redirecting a valid launch only because cookie is missing
   - make the gate a soft launch-required guard rather than an authorization layer when using URL
     fragment bootstrap
6. Ensure every API route still checks DB membership.
7. Keep uninstall and remove-user behavior unchanged.

## Required Client Changes

1. Add an auth/session client module that stores the app session token.
2. Wrap `fetch` calls so all protected requests include `Authorization: Bearer <token>`.
3. Update SWR fetchers to use the wrapper.
4. On 401, route to `/launch-required` or show an embedded relaunch state.
5. On logout, clear in-memory/sessionStorage token and call `/api/logout`.
6. Preserve `context` and `channel` query params as today.
7. Do not rely on `credentials: "include"` for app API authentication.

## CSRF And XSS Tradeoff

Moving from cookies to bearer auth reduces CSRF risk because the browser will not automatically
attach credentials to cross-site requests. It increases the importance of XSS prevention because
browser JS can access the bearer token.

Mitigations:

- Strict CSP for app HTML.
- Avoid inline scripts except a carefully escaped bootstrap token script if using Option B.
- Do not render raw CMS content inside the app without sanitization.
- Never put bearer tokens in logs, Sentry contexts, query strings, or Platform API payloads.
- Keep app session short-lived.

## Logging Redaction Updates

Add these fields to logger and Sentry scrubbers if not already present:

- `authorization`
- `appSession`
- `appSessionToken`
- `bearer`
- `x-arcane-session`
- `signed_payload_jwt`

The current logger already redacts `authorization`, `cookie`, JWT-like fields, secrets, and access
tokens. A rebuild should verify Sentry scrubbing covers auth route bodies and bearer tokens.

## Tests To Add

| Test | Expected result |
| --- | --- |
| API request with valid bearer token and no cookie | 200 |
| API request with expired bearer token and valid DB membership | 401 |
| API request with valid token but removed `StoreUser` | 401 |
| API request with no bearer token and no cookie | 401 |
| API request with cookie but no bearer token | 401 |
| `/api/load` in no-cookie browser | redirects/bootstrap succeeds |
| HTML route without cookie but valid bootstrap fragment | app renders |
| Logout after bearer auth | token cleared and future API calls fail |
| Uninstall after bearer auth | token cleared from DB and membership removed |

## Initial Build Auth Plan

1. Add bearer support.
2. Update client fetchers to send bearer token.
3. Add monitoring for no-cookie launch success and bearer-auth request counts.
4. Update entry gate to stop requiring cookies for valid launch flows.
5. Ship no-cookie browser tests.
6. Verify there are no cookie-auth code paths in protected API routes before launch.
7. Treat any future cookie compatibility as a separate migration project with telemetry, expiry
   date, and removal plan.

Do not make cookies a launch dependency. This is a new app, so start cookieless-only.

## BigCommerce-Specific Constraints

- Use `CLIENT_SECRET` only server-side.
- Verify BigCommerce signed payloads server-side.
- Do not trust client-provided store hashes for tenant selection.
- `context=store/<hash>` is navigation context, not authorization.
- Access tokens must remain encrypted at rest and decrypted server-side only.
- App load must stay idempotent because BigCommerce may repeat callbacks.
