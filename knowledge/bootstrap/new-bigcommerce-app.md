# Bootstrap A New BigCommerce App

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-04-25`

## Purpose

Use this checklist when creating a new sibling app in this workspace.

## Read First

1. `knowledge/00-overview.md`
2. `knowledge/01-working-rules.md`
3. `knowledge/02-architecture.md`
4. `knowledge/bigcommerce/auth-session.md`
5. `knowledge/bigcommerce/embed-security.md`
6. `knowledge/bigcommerce/env-and-secrets.md`
7. relevant platform docs

## Decide Before Coding

- app name and folder name
- whether the app is free only or paid
- whether the app needs BigCommerce webhooks
- whether the app needs background jobs
- whether the app is page/content oriented or admin/data oriented
- whether existing shared code should be extracted into `packages/` now or copied intentionally

## Minimum Files To Create

Inside the new app repo:

- `AGENTS.md`
- `CLAUDE.md`
- `app/layout.tsx`
- `app/page.tsx`
- `context/session.tsx`
- `lib/auth.ts`
- `lib/security.ts`
- `proxy.ts`
- `app/api/auth/route.ts`
- `app/api/load/route.ts`
- `app/api/logout/route.ts`
- `app/api/uninstall/route.ts`
- `app/api/removeUser/route.ts`
- `prisma/schema.prisma`
- `.env.example`
- `docs/index.md`
- `docs/apps/<app-name>/overview.md`
- `docs/ai/progress/current-task.md`

## Build Order

1. embedded shell and providers
2. auth/session lifecycle
3. BC service wrappers
4. first product slice
5. plan/billing if needed — see billing setup below
6. history/logging if needed
7. app-local deep-dive docs

## Billing Setup (if the app has paid plans)

Read `knowledge/bigcommerce/unified-billing-api.md` in full before writing any billing code.

**Files to create** (copy from `duplicator/lib/services/billing/` and adjust):

| File | What to copy | What to change |
|---|---|---|
| `lib/services/billing/bigcommerce.ts` | Entire file verbatim | GraphQL query fields only if you need different subscription fields |
| `lib/services/billing/client.ts` | Interface only | None |
| `lib/services/billing/subscription.ts` | `mapBillingProductLevelToTier`, `mapSubscriptionStatus`, `selectActiveSubscription` | Tier names if your tiers differ |
| `lib/services/billing/reconcile.ts` | `syncPlanFromSubscription`, `syncPlanFromWebhookPayload` | Nothing unless your Plan DB shape differs |
| `types/billing.ts` | `BillingCheckout`, `BillingCheckoutItemInput`, `BillingSubscription` | None |
| `app/api/billing/webhook/route.ts` | Entire file | Nothing |
| `app/api/billing/checkout/route.ts` | Logic pattern | Plan-specific fields |
| `app/api/billing/return/route.ts` | Entire file | Nothing |
| `app/api/billing/cancel/route.ts` | Entire file | Nothing |

**Critical invariants — never break these:**

1. `createCheckout` must use the `items` array format with namespaced IDs — see the implementation pattern in `unified-billing-api.md`
2. `listSubscriptionsByStore` filters must use `toScopeId()` and `toProductId()` — raw IDs are silently ignored
3. `scopeId` stored in the app DB must be the **raw store hash** — use `extractStoreHash()` when mapping subscription responses
4. `productLevel` filter must use `!== undefined` — empty string `""` is valid and must not be dropped
5. `BC_APPLICATION_ID` must be the **numeric** app ID, not an arbitrary string

**Environment variables** — copy the billing block from `duplicator/.env.example` into the new app's `.env.example`.

**Test server** — set `BC_UNIFIED_BILLING_API_URL=http://localhost:4010` to develop against the local billing test server at `billing-server/` instead of the real BC API.

## Minimum Production-Ready Checklist

- server-side auth for every protected route
- no client exposure of BC access token
- uninstall behavior explicitly decided
- env vars documented
- at least one validation path for core business logic
- logging for install/auth/billing/webhook failures
- app-local docs plus shared-knowledge references

## Reference Pattern For App-Local Docs

App-local `AGENTS.md` should say:

- read root workspace rules first
- then read the app's own docs
- app-specific rules may add constraints on top of shared defaults

App-local docs should:

- link to shared auth/billing/security docs
- document only the product-specific layer locally
