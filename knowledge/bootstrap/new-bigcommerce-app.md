# Bootstrap A New BigCommerce App

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-05-05`

## Purpose

Use this checklist when creating a new app inside `apps/` in this monorepo.

## Read First

1. `knowledge/architecture.md` — full platform architecture and hosting decisions
2. `knowledge/working-rules.md` — non-negotiable rules
3. `knowledge/bigcommerce/auth-session.md`
4. `knowledge/bigcommerce/embed-security.md`
5. `knowledge/bigcommerce/env-and-secrets.md`
6. Relevant platform docs

## Decide Before Coding

- App name and folder name (will live at `apps/<name>/`)
- Whether the app is free only or paid
- Whether the app needs BigCommerce webhooks
- Whether the app needs background jobs
- Whether the app is page/content oriented or admin/data oriented
- Whether existing shared code should be extracted into `packages/` now or copied intentionally

## Minimum Files To Create

```
apps/<name>/
  CLAUDE.md                      # app-specific Claude instructions
  AGENTS.md                      # app-specific agent instructions
  app/layout.tsx
  app/page.tsx
  context/session.tsx
  lib/auth.ts
  lib/platform.ts
  lib/security.ts
  proxy.ts
  app/api/auth/route.ts
  app/api/load/route.ts
  app/api/logout/route.ts
  app/api/uninstall/route.ts
  app/api/removeUser/route.ts
  prisma/schema.prisma
  .env.example
  docs/index.md                  # app doc index
  docs/overview.md               # feature areas, plan tiers, key files
  docs/progress/current-task.md  # current task state (update after every task)
```

## CLAUDE.md / AGENTS.md Template

App-level instruction files should:

1. Start with: "You are in `apps/<name>/`. Knowledge is at `../../knowledge/`."
2. List read-first order: `../../knowledge/architecture.md`, `../../knowledge/working-rules.md`
3. Provide a task-filtered knowledge table — load only what the current task needs
4. List app-specific commands, env vars, and constraints
5. Point to `docs/` for product docs

Reference an existing app (e.g. `apps/duplicator/CLAUDE.md`) as a template.

## Add To Root Workspace

Add a dev script to the root `package.json`:

```json
"dev:<name>": "pnpm --filter <name> dev"
```

Add a one-page app summary at `knowledge/apps/<name>.md` for cross-app context.

## Build Order

1. Embedded shell and providers
2. Auth/session lifecycle
3. Platform API lifecycle sync
4. BC service wrappers
5. First product slice
6. Plan/billing if needed — see billing setup below
7. History/logging if needed
8. App-local deep-dive docs

## Platform API Lifecycle Sync

Every BigCommerce app should register install/load/uninstall state through Platform API. The
app-local database remains the operational source for the app, but Platform API owns cross-app
store metadata and subscription snapshots.

**Package and config setup:**

1. Add `@arcane/platform-client` as a workspace dependency.
2. Add `@arcane/platform-client` to `next.config.ts` `transpilePackages`.
3. Add optional env vars to `.env.example` and app instructions:
   - `PLATFORM_API_URL=http://localhost:4020`
   - `PLATFORM_API_TOKEN=`

**Files to create** (copy from `apps/duplicator/lib/platform.ts` and adjust):

| File | What to copy | What to change |
|---|---|---|
| `lib/platform.ts` | Platform client factory, store-hash extraction, install/uninstall sync helpers | `APP_SLUG` and `APP_NAME` |

**Route wiring:**

1. In `app/api/auth/route.ts`, call `syncPlatformInstall(session, 'install')` after local `setSession(session)`.
2. In `app/api/load/route.ts`, call `syncPlatformInstall(session, 'load')` after local `setSession(session)`.
3. In `app/api/uninstall/route.ts`, call `syncPlatformUninstall(session)` after local uninstall cleanup.
4. Keep Platform API failures non-fatal so BigCommerce lifecycle callbacks still succeed locally.

**Backfill requirement:**

Existing apps need a one-time script that reads app-local install and billing records and calls
Platform API through `@arcane/platform-client`. Do not connect backfill scripts directly to the
Platform DB.

## Billing Setup (if the app has paid plans)

Read `knowledge/bigcommerce/unified-billing-api.md` in full before writing any billing code.

**Files to create** (copy from `apps/duplicator/lib/services/billing/` and adjust):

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

1. `createCheckout` must use the `items` array format with namespaced IDs — see `unified-billing-api.md`
2. `listSubscriptionsByStore` filters must use `toScopeId()` and `toProductId()` — raw IDs are silently ignored
3. `scopeId` stored in the app DB must be the **raw store hash** — use `extractStoreHash()` when mapping subscription responses
4. `productLevel` filter must use `!== undefined` — empty string `""` is valid and must not be dropped
5. `BC_APPLICATION_ID` must be the **numeric** app ID, not an arbitrary string

**Environment variables** — copy the billing block from `apps/duplicator/.env.example` into the new app's `.env.example`.

**Test server** — set `BC_UNIFIED_BILLING_API_URL=http://localhost:4010` to develop against `apps/billing-server/` instead of the real BC API.

## Minimum Production-Ready Checklist

- Server-side auth for every protected route
- No client exposure of BC access token
- Uninstall behavior explicitly decided
- Env vars documented in `.env.example`
- At least one validation path for core business logic
- Logging for install/auth/billing/webhook failures
- App-local docs in `docs/` plus references to shared knowledge
