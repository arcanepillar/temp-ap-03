# BigCommerce Env And Secrets

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-04-29`
- Seed source: `apps/duplicator/lib/auth.ts`, `apps/duplicator/lib/security.ts`, `apps/duplicator/lib/encryption.ts`, `apps/duplicator/lib/services/billing/bigcommerce.ts`

## Required — Always

These must be set or the app will not function at all:

- `CLIENT_ID` — BigCommerce OAuth app client ID
- `CLIENT_SECRET` — BigCommerce OAuth app client secret (also used to verify signed payloads)
- `AUTH_CALLBACK` — Full URL of the install callback (`https://your-app.com/api/auth`)
- `JWT_KEY` — Secret used to sign the app session cookie; min 32 chars, random
- `TOKEN_ENCRYPTION_KEY` — AES-256 key for encrypting BC access tokens at rest; must be exactly 32 bytes of random data, base64-encoded (see below)
- `DATABASE_URL` — PostgreSQL connection string (auto-injected by Railway)

## Required — Billing (if app has paid plans)

These break billing silently if missing — apps treat unknown plan IDs as the free/default tier:

- `BC_PLAN_ID_STARTER` — the `productLevel` string for the Starter plan in BC Unified Billing
- `BC_PLAN_ID_PRO` — the `productLevel` string for the Pro plan
- `BC_PLAN_ID_PLUS` — the `productLevel` string for the Plus plan
- `BC_APPLICATION_ID` — numeric app ID from the BC Developer Portal (required for Unified Billing API calls)
- `BC_PARTNER_ACCOUNT_UUID` — partner account UUID (required for Unified Billing API)
- `BC_ACCOUNT_API_TOKEN` — account-level API token for Unified Billing GraphQL calls
- `BC_UNIFIED_BILLING_API_URL` — base URL for BC Unified Billing API; defaults to `https://api.bigcommerce.com`; set to `http://localhost:4010` for local dev against `billing-server`

## Optional — Dev / Operational

- `API_URL` — override for the BC API base URL (used in rare testing scenarios)
- `LOGIN_URL` — override for the BC login URL
- `BIGCOMMERCE_FRAME_ANCESTORS` — space-separated origins for the `frame-ancestors` CSP directive; defaults to `https://store.mybigcommerce.com`
- `ENFORCE_EMBED_CHECK` — set to `true` to require a valid embedded session on all entry requests via `proxy.ts`; omit in local dev to bypass the iframe requirement
- `ADMIN_STORE_HASH` — when set, restricts admin routes to sessions from that specific store hash only; required for apps with an admin panel

## Rules And Invariants

- `CLIENT_SECRET`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`, and database credentials are secrets — never log, expose to clients, or commit to source control.
- `AUTH_CALLBACK` is operationally sensitive even if not secret; it controls redirects, cookie security, and trusted-origin checks.
- BigCommerce store access tokens must be encrypted with `TOKEN_ENCRYPTION_KEY` before being persisted and decrypted server-side only.
- Client code must never receive the decrypted store access token.
- Billing plan IDs belong in environment config so commercial mapping can change without code edits.
- Unified Billing GraphQL calls use account-level credentials (`BC_ACCOUNT_API_TOKEN`), not store access tokens.

## TOKEN_ENCRYPTION_KEY Format

The key must be exactly **32 bytes** (256 bits) of random data, stored as a base64-encoded string:

```bash
# Generate a valid key:
openssl rand -base64 32
```

AES-256 requires exactly 32 bytes after base64-decode. A key that is the wrong length will cause decryption errors at runtime, not at startup.

To rotate the key: decrypt all stored tokens with the old key, re-encrypt with the new key, then swap the env var. Do not swap the var before re-encrypting — existing tokens become permanently unreadable.

## What Breaks At Startup vs. At Route Execution

| Missing var | When it breaks |
|-------------|---------------|
| `DATABASE_URL` | Startup — Prisma cannot connect |
| `CLIENT_SECRET` | First auth callback or webhook hit |
| `JWT_KEY` | First request that reads or sets the session cookie |
| `TOKEN_ENCRYPTION_KEY` | First route that decrypts a stored access token |
| `BC_PLAN_ID_*` | Silently — all stores map to free tier |
| `BC_APPLICATION_ID` | First Unified Billing API call |
| `AUTH_CALLBACK` | First install or load callback |

## Risks

- Incorrect `AUTH_CALLBACK` breaks cookies, origin checks, and redirect behavior.
- Rotating `TOKEN_ENCRYPTION_KEY` without migrating stored tokens makes them permanently unreadable.
- Missing `BC_PLAN_ID_*` vars cause silent billing mis-mapping — no error thrown.

## Related Docs

- [auth-session.md](./auth-session.md)
- [embed-security.md](./embed-security.md)
