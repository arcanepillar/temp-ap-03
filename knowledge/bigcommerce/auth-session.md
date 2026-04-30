# BigCommerce Auth And Session

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-04-20`
- Seed source: `page-duplicate/lib/auth.ts`, `page-duplicate/lib/db.ts`, `page-duplicate/app/api/auth/route.ts`, `page-duplicate/app/api/load/route.ts`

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

### Logout / Remove User / Uninstall

- logout should invalidate future API access for that user/store session
- remove-user should delete or revoke user-to-store access without uninstalling the store
- uninstall should revoke store access and memberships
- if durable plan or billing state should survive reinstall, uninstall must revoke access rather
  than deleting the store row

## Risks

- rotating the app JWT key without a migration plan invalidates all active sessions
- misconfigured callback origin breaks redirects, trusted-origin checks, and cookie security
- skipping the DB membership check leaves stale cookies too powerful

## Related Docs

- [embed-security.md](./embed-security.md)
- [env-and-secrets.md](./env-and-secrets.md)
