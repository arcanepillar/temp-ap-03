# BigCommerce Auth And Session

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-04-29`
- Seed source: `apps/duplicator/lib/auth.ts`, `apps/duplicator/lib/db.ts`, `apps/duplicator/app/api/auth/route.ts`, `apps/duplicator/app/api/load/route.ts`

## Summary

Use the standard embedded-app lifecycle: install authorization, signed app load, signed cookie
session, and server-side token use only. The browser should hold only app-owned context, not the
BigCommerce access token.

## Rules And Invariants

- OAuth and signed payload verification should live in one shared auth module per app.
- The app session cookie should contain store/user context only.
- BigCommerce access tokens must stay encrypted at rest and decrypted only on the server.
- API routes must resolve the current session through server-side verification, not client-provided
  store identifiers.
- Install/load callbacks must be idempotent so repeated BigCommerce callbacks converge on the same
  local state.

## Default Flow

### Install

1. BigCommerce calls the install callback route.
2. The app exchanges the query params for a BC session payload.
3. The app upserts local `User`, `Store`, and `StoreUser` records.
4. The app signs its own session cookie and redirects back into the embedded app.

### App Load

1. BigCommerce loads the app with a signed payload.
2. The app verifies the payload.
3. The app refreshes local store/user membership state.
4. The app ensures baseline store plan state exists.
5. The app reissues the app cookie and redirects back into the embedded path.

### Authenticated API Use

1. Route reads app cookie.
2. Cookie signature is verified.
3. Store/user membership is verified in the database.
4. Only then is the BC access token loaded and decrypted for service-layer use.

### Logout

Logout invalidates the current session without touching durable store or billing state.

1. Delete the session cookie (`res.setHeader('Set-Cookie', expiredCookieHeader)`).
2. The user must go through app load again to re-establish a session.

No server-side revocation record is needed unless the app needs to block reuse of stolen cookies
— the cookie signature and short TTL are the primary protection.

### Remove User

BigCommerce calls this when a user is removed from a store in the BC control panel.

1. Delete the `StoreUser` row for `(userId, storeId)`.
2. Keep the `User` and `Store` rows — they are not affected.
3. The removed user's cookie (if any) will fail the DB membership check on the next API call.

### Uninstall

BigCommerce calls this when a merchant uninstalls the app.

1. Clear or null the `Store.accessToken` (the encrypted BC access token) — the token is revoked
   by BC anyway, so keeping it serves no purpose.
2. Revoke all `StoreUser` memberships for the store (delete rows or set a revoked flag).
3. **Do NOT delete the `Store` row** if billing records or plan history should survive reinstall.
   Keep the row with a null/cleared token and an `uninstalledAt` timestamp.
4. Billing subscription records in the app DB should be kept — they inform reconciliation if the
   merchant reinstalls and a subscription is already active on BC's side.

## Session Cookie

- Cookie name: typically `bc_app_session` (defined per app in `lib/auth.ts`)
- Cookie options: `httpOnly: true`, `sameSite: 'none'`, `secure: true`, `partitioned: true`
- Signed as a JWT using `JWT_KEY`; include `iat` (issued at) and `exp` (expires at) claims
- Default TTL: 7 days. Reissued on every app load callback to reset the clock.
- Payload contains: `storeHash`, `userId`, and any fast-path context needed to avoid a DB round-trip on every request

## Risks

- Rotating the app JWT key without a migration plan invalidates all active sessions.
- Misconfigured callback origin breaks redirects, trusted-origin checks, and cookie security.
- Skipping the DB membership check leaves stale cookies too powerful.
- Uninstall handlers that delete the `Store` row lose billing history across reinstalls.

## Related Docs

- [embed-security.md](./embed-security.md)
- [env-and-secrets.md](./env-and-secrets.md)
