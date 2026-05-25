# Widget Templates App — Security

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-05-04`
- Canonical sources: `lib/auth.ts`, `lib/admin-auth.ts`, `lib/security.ts`, `src/server/**`,
  `lib/services/plan-enforcer.ts`, `lib/services/channel-templates.ts`

## Summary

This app adds product-specific entitlement enforcement on top of the reusable BigCommerce auth
and embed model. The main trust boundary is the authenticated server route. Client gating is
display-only and never replaces server checks.

## Auth Guards

- All merchant routes: `getSession(request)` required — validates the `bc_app_session` cookie
  and resolves `{ storeHash, userId, accessToken }`.
- Admin routes (`/admin`, `/api/admin/**`): `getAdminSession(request)` additionally enforces
  that `storeHash === ADMIN_STORE_HASH`. Unset `ADMIN_STORE_HASH` returns 503.
- Embed entry: the Hono HTML gate checks the BigCommerce iframe origin before serving the app shell HTML.
  `ENFORCE_EMBED_CHECK=true` makes this check strict; omit for local dev.

## Plan Enforcement

- `canPerformAction(tier, 'merchantTemplates')` guards all merchant template create/update/delete
  routes — 403 returned for free/starter/pro stores.
- `canPerformAction(tier, 'placementHistory')` gates the History view on the placements page.
- `assertPlanCoversChannel(accessToken, storeHash, channelId)` is called before enabling templates
  or creating placements on any channel. Free plans enforce `lockedChannelId`; paid plans enforce
  `activatedChannelIds`.
- Plan enforcement is always server-side. Client `PlanGate` components are display-only.

## Admin Route Guard

- `ADMIN_STORE_HASH` is a required secret for the `/admin` panel. Without it, the admin layout
  returns 503 before rendering.
- Admin routes are never exposed to merchant session cookies — they require `getAdminSession`
  which decodes the session token without touching the merchant DB.

## Trust Boundaries

- The Hono HTML gate is an HTML-entry guard only. It may reject stale or non-embedded launches before
  the app shell renders, but it is not an authorization layer for API routes.
- Clients supply channel id, template id, placement metadata, and template content (merchant
  templates). The server owns session validation, store identity, plan checks, channel checks,
  BC API calls, and all writes.
- BigCommerce access tokens never leave the server. Tokens are encrypted at rest using
  `TOKEN_ENCRYPTION_KEY` before DB writes.

## Invariants

- Admin partial `PATCH` routes must preserve omitted nullable fields (schema, HTML/CSS/JS,
  config JSON, style JSON). Stripping `undefined` keys before Prisma and using `Prisma.DbNull`
  for explicit null on nullable `Json` columns prevents silent data loss.
- `WidgetTemplate` content fields are assembled into the BC payload at provision time.
  The assembled payload is never written to the app DB.
- Merchant template HTML/CSS/JS/query/schema are sent to BC and never stored in the app DB.
- Placement delete is best-effort on the BC side — a 404 from BC does not block local cleanup.
- Uninstall revokes BC access and deletes store-scoped widget rows; `Plan` and `BillingChange`
  rows are retained for billing continuity.
- `withContext` must only be used for SPA navigation. Never use it in SWR
  keys or `fetch()` calls.

## Security Dependencies

- Reusable auth/session model: [../../../knowledge/bigcommerce/auth-session.md](../../../knowledge/bigcommerce/auth-session.md)
- Embed and cookie rules: [../../../knowledge/bigcommerce/embed-security.md](../../../knowledge/bigcommerce/embed-security.md)
- Env and secret handling: [../../../knowledge/bigcommerce/env-and-secrets.md](../../../knowledge/bigcommerce/env-and-secrets.md)
