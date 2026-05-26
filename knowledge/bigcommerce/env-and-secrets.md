# BigCommerce Env And Secrets

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-05-16`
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

These are required for Unified Billing API calls. Plan ID aliases are optional when app manifests
use the same BigCommerce `productLevel` as the app `planKey`.

- `BC_PLAN_ID_STARTER` — optional provider `productLevel` alias for the Starter plan
- `BC_PLAN_ID_PRO` — optional provider `productLevel` alias for the Pro plan
- `BC_PLAN_ID_PLUS` — optional provider `productLevel` alias for the Plus plan
- `BC_APPLICATION_ID` — numeric app ID from the BC Developer Portal (required for Unified Billing API calls)
- `BC_PARTNER_ACCOUNT_UUID` — partner account UUID (required for Unified Billing API)
- `BC_ACCOUNT_API_TOKEN` — account-level API token for Unified Billing GraphQL calls
- `BC_UNIFIED_BILLING_API_URL` — base URL for BC Unified Billing API; defaults to `https://api.bigcommerce.com`; set to `http://localhost:4010` for local dev against `billing-server`. Preferred value is the API origin, but the shared billing client also normalizes `/accounts/{partnerAccountUuid}` and full `/accounts/{partnerAccountUuid}/graphql` endpoint values.

## Optional — Dev / Operational

- `API_URL` — override for the BC API base URL (used in rare testing scenarios)
- `LOGIN_URL` — override for the BC login URL
- `BIGCOMMERCE_FRAME_ANCESTORS` — space-separated origins for the `frame-ancestors` CSP directive; defaults to `https://store.mybigcommerce.com`
- `ENFORCE_EMBED_CHECK` — set to `true` to require a valid embedded session on all entry requests via `proxy.ts`; omit in local dev to bypass the iframe requirement
- `ADMIN_STORE_HASH` — when set, restricts admin routes to sessions from that specific store hash only; required for apps with an admin panel

## Local Env File Loading

During the Hono + Vite migration, Duplicator and Widgets load app-local dotenv files from the app
working directory before starting the Hono server. This preserves the local development convention
used by Next while Railway continues to provide real environment variables directly.

Load order keeps existing `process.env` values highest priority, then reads:

1. `.env.${NODE_ENV}.local`
2. `.env.local` except when `NODE_ENV=test`
3. `.env.${NODE_ENV}`
4. `.env`

The first value found wins because later files do not override already-set variables.

Before manual BigCommerce sandbox smoke for the Hono runtime, run the app-local
`pnpm preflight:hono` command. It validates required OAuth/session/database vars, Unified Billing
vars, the `TOKEN_ENCRYPTION_KEY` byte length, public HTTPS `AUTH_CALLBACK` shape, and app-specific
requirements such as Widgets `ADMIN_STORE_HASH`.

## Rules And Invariants

- `CLIENT_SECRET`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`, and database credentials are secrets — never log, expose to clients, or commit to source control.
- `AUTH_CALLBACK` is operationally sensitive even if not secret; it controls redirects, cookie security, and trusted-origin checks.
- BigCommerce store access tokens must be encrypted with `TOKEN_ENCRYPTION_KEY` before being persisted and decrypted server-side only.
- Client code must never receive the decrypted store access token.
- Billing plan catalogs belong in app-owned TypeScript manifests. Environment `BC_PLAN_ID_*` values
  are provider-level aliases for deployed BigCommerce products, not the source of feature gates or
  pricing.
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
| `BC_PLAN_ID_*` | Only if BigCommerce uses custom product levels; unset aliases fall back to manifest plan keys |
| `BC_APPLICATION_ID` | First Unified Billing API call |
| `AUTH_CALLBACK` | First install or load callback |

## Risks

- Incorrect `AUTH_CALLBACK` breaks cookies, origin checks, and redirect behavior.
- Rotating `TOKEN_ENCRYPTION_KEY` without migrating stored tokens makes them permanently unreadable.
- Unknown non-empty BigCommerce product levels fail closed to free access and should be monitored
  through billing reconciliation metadata.

## Optional — Notifications (`@arcane/notifications`)

All notification vars are optional. If absent, the package no-ops silently — installs and billing flows are unaffected.

- `RESEND_API_KEY` — Resend API key for transactional email. Omit to disable email sending entirely.
- `NOTIFICATIONS_FROM_EMAIL` — Sender address (e.g. `noreply@arcanepillar.com`). Must use a Resend-verified domain.
- `BREVO_API_KEY` — Brevo API key for CRM contact sync. Omit to disable CRM sync entirely.
- `BREVO_LIST_ID_ACTIVE` — Numeric Brevo list ID for active installs.
- `BREVO_LIST_ID_TRIALING` — Numeric Brevo list ID for trialing stores.
- `BREVO_LIST_ID_CHURNED` — Numeric Brevo list ID for churned/uninstalled stores.

**Prerequisites before setting these in production:**
1. Verify sending domain in Resend dashboard.
2. Pre-create custom contact attributes in Brevo dashboard — see `knowledge/packages/notifications.md`.
3. Create three Brevo lists per app and record their IDs.

## Related Docs

- [auth-session.md](./auth-session.md)
- [embed-security.md](./embed-security.md)
