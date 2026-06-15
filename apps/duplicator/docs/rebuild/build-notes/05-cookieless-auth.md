# 05. Cookieless Auth

## Goal

Implement BigCommerce install/load auth and app-issued bearer sessions with no production cookie
fallback.

## Why This Exists

BigCommerce embedded apps must work without third-party cookies. The browser gets a short-lived app
session token, not the BigCommerce access token. All protected APIs use `Authorization: Bearer`.

## Learn Before Coding

- BigCommerce OAuth install flow.
- OAuth `state` generation, persistence, expiry, and one-time replay protection.
- BigCommerce signed load payload verification.
- Difference between BigCommerce access token and app session token.
- Why cookies are not accepted as protected API auth.
- Why `context=store/<hash>` is navigation context, not authorization.

## Files To Create

```txt
packages/bigcommerce-auth/
apps/duplicator/lib/auth.ts
apps/duplicator/src/server/routes/auth.ts
apps/duplicator/src/client/auth-session.ts
apps/duplicator/src/client/api-client.ts
```

## Routes

```txt
GET /api/auth
GET /api/load
POST /api/logout
POST /api/uninstall
POST /api/removeUser
GET /api/session
```

## Required Behavior

- `/api/auth` exchanges OAuth code and stores encrypted access token.
- `/api/auth` validates a previously issued OAuth state value before exchanging the code.
- `/api/load` verifies signed payload and issues app session JWT.
- Client stores app session in memory or session storage.
- Client sends `Authorization: Bearer <token>` on protected requests.
- Protected API requests with only cookies return 401.
- Logout clears client-held token.
- Uninstall clears token/membership but preserves durable billing/support records.

## OAuth State Requirements

Use a server-issued OAuth state record instead of trusting callback parameters directly.

Required behavior:

- Generate high-entropy state before redirecting to BigCommerce OAuth.
- Store only a hashed state value in `OAuthState`.
- Include expiry, request ID, optional store/user hint, and consumed timestamp.
- Reject missing, expired, unknown, already-consumed, or mismatched state.
- Mark state consumed before or atomically with token exchange handling so replay fails.
- Delete expired/consumed state rows through retention cleanup.
- Never log the raw state value.

## Acceptance Criteria

- No-cookie browser launch succeeds.
- OAuth install rejects missing, expired, mismatched, and replayed state.
- Protected API with valid bearer succeeds.
- Protected API with no bearer fails.
- Protected API with cookie but no bearer fails.
- Removed `StoreUser` invalidates the session.
- BigCommerce access token never reaches the browser.

## Verification

```bash
pnpm --filter duplicator test -- auth
pnpm --filter duplicator test -- auth-routes
pnpm --filter duplicator test -- oauth-state
pnpm --filter duplicator test:e2e -- no-cookie-launch
```

## Codex Review Questions

- What is inside the app session JWT?
- What must never be inside the app session JWT?
- What DB checks happen after JWT verification?
- Why is logout different in bearer auth than cookie auth?
