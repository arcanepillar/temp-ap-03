# BigCommerce Env And Secrets

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-04-20`
- Seed source: `page-duplicate/lib/auth.ts`, `page-duplicate/lib/security.ts`, `page-duplicate/lib/encryption.ts`, `page-duplicate/lib/services/billing/bigcommerce.ts`

## Required Defaults

- `CLIENT_ID`
- `CLIENT_SECRET`
- `AUTH_CALLBACK`
- `JWT_KEY`
- `TOKEN_ENCRYPTION_KEY`
- `DATABASE_URL`

## Common Optional Env

- `API_URL`
- `LOGIN_URL`
- `BIGCOMMERCE_FRAME_ANCESTORS`
- `BC_PLAN_ID_STARTER`
- `BC_PLAN_ID_PRO`
- `BC_PLAN_ID_PLUS`
- `BC_APPLICATION_ID`
- `BC_PARTNER_ACCOUNT_UUID`
- `BC_ACCOUNT_API_TOKEN`
- `BC_UNIFIED_BILLING_API_URL`
- `ENFORCE_EMBED_CHECK` — `true` enables strict embedded-request gating; omit to bypass (dev default)
- `ADMIN_STORE_HASH` — when set, restricts admin routes to sessions from that store hash only

## Rules And Invariants

- `CLIENT_SECRET`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`, and database credentials are secrets.
- `AUTH_CALLBACK` is operationally sensitive even if not secret; it affects redirects, cookie
  security, and trusted-origin checks.
- BigCommerce store access tokens must be encrypted before persistence.
- Client code must never receive the decrypted store access token.
- Billing plan ids belong in environment config so commercial mapping can change without code edits.
- Unified Billing GraphQL calls use account-level credentials, not store access tokens.

## Operational Notes

- `API_URL` and `LOGIN_URL` are optional BigCommerce client overrides.
- `BIGCOMMERCE_FRAME_ANCESTORS` participates in framing policy.
- `BC_UNIFIED_BILLING_API_URL` is for controlled overrides or local test doubles.
- `ENFORCE_EMBED_CHECK=true` enables stricter embedded-request gating in `proxy.ts`.
- `ADMIN_STORE_HASH` is an app-operator guard; apps without an admin panel do not need it.

## Risks

- missing required env breaks startup or route execution
- incorrect callback origin can break cookies, origin checks, or redirect behavior
- rotating the token encryption key without migration makes stored tokens unreadable

## Related Docs

- [auth-session.md](./auth-session.md)
- [embed-security.md](./embed-security.md)
