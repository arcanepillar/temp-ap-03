# Page Duplicator Security

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-04-19`
- Canonical sources: `app/api/bc/duplicate/route.ts`, `app/api/plan/route.ts`, `app/api/history/route.ts`, `app/api/restore/[id]/apply/route.ts`, `app/api/layouts/import/route.ts`, `lib/auth.ts`, `lib/db.ts`, `lib/security.ts`, `proxy.ts`

## Summary

This app adds product-specific enforcement on top of the reusable BigCommerce auth and embed
model. The main trust boundary is still the authenticated server route.

## Rules And Invariants

- Plan enforcement happens server-side in `POST /api/bc/duplicate`, even when the UI already hides actions.
- Free-plan requests are limited to 5 total duplications and become locked to the first channel
  used successfully.
- Paid plans enforce `activatedChannelIds` when present; one-channel paid plans can materialize
  that allowlist lazily on first successful use.
- Destination page creation happens server-side after session validation.
- Logout checks the trusted app origin before mutating session state.
- Restore requires ownership of the `RestorePoint.storeHash`.
- Layout import normalizes the uploaded regions server-side before publish.
- Duplication logs are written server-side and failure logs are best-effort only.
- Client-provided staging data influences content shape, but the server still decides whether the request is allowed to run.

## Trust Boundaries

- `proxy.ts` is only an HTML-entry guard. It may reject stale or non-embedded launches before the
  app renders, but it is not an authorization layer.
- Client UI can compose `selectedWidgets`, `finalRegions`, import payloads, and destination choices.
- Server owns session validation, store identity, plan checks, channel checks, page creation,
  restore-point capture, and publishing.
- BigCommerce access tokens never leave the server.

## Security Dependencies

- Reusable auth/session model: [../../../knowledge/bigcommerce/auth-session.md](../../../knowledge/bigcommerce/auth-session.md)
- Embed and cookie rules: [../../../knowledge/bigcommerce/embed-security.md](../../../knowledge/bigcommerce/embed-security.md)
- Env and secret handling: [../../../knowledge/bigcommerce/env-and-secrets.md](../../../knowledge/bigcommerce/env-and-secrets.md)
