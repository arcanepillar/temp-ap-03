# Bootstrap A New BigCommerce App

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-06-13`

## Purpose

Use this checklist when creating a new embedded BigCommerce app inside `apps/` in this monorepo.

Default to a Hono + Vite + React app unless the app has a specific reason to use Next.js. Duplicator
is the reference implementation for the shared embedded-app foundation, and future apps should
consume shared packages and app-kit helpers instead of copying app-local wiring by hand.

The target workflow is manifest-first: create `arcane.app.config.ts`, generate the app shell and
reference docs from that manifest, then add product-specific workflows.

## Read First

1. `knowledge/architecture.md` — full platform architecture and hosting decisions
2. `knowledge/working-rules.md` — non-negotiable rules
3. `knowledge/bigcommerce/auth-session.md`
4. `knowledge/bigcommerce/embed-security.md`
5. `knowledge/bigcommerce/env-and-secrets.md`
6. `apps/duplicator/docs/rebuild/target-architecture-contract.md`
7. `apps/duplicator/docs/rebuild/bigcommerce-standards-checklist.md`
8. `apps/duplicator/docs/rebuild/day-one-readiness.md`
9. `apps/duplicator/docs/rebuild/standards-evidence-schema.md`
10. `apps/duplicator/docs/rebuild/webhook-lifecycle.md`
11. Relevant platform docs

## Decide Before Coding

- App name and folder name (will live at `apps/<name>/`)
- Whether the app is free only or paid
- Whether the app needs BigCommerce webhooks
- Whether the app needs background jobs
- Whether the app is page/content oriented or admin/data oriented
- Which existing shared packages or app-kit helpers the app should consume
- Whether new reusable behavior belongs in `packages/` before the product code is added
- Which BigCommerce Marketplace standards are required, conditional, or not applicable for this
  app
- Which day-one readiness categories are required, conditional, future, or not applicable for this
  app

## Default Embedded App Stack

Use this runtime shape for new embedded admin apps:

- Cloudflare Worker running Hono for lifecycle routes, API routes, static asset serving, health,
  readiness, and internal cron endpoints.
- Vite React SPA for the embedded merchant UI.
- Cloudflare Hyperdrive for runtime Postgres access.
- Railway Postgres as the initial operational database provider.
- Neon Postgres as the later app-by-app migration target when an app needs more isolation,
  recovery, or scaling controls.
- Cloudflare R2 for restore snapshots, layout exports, job artifacts, debug bundles, and large
  generated files.
- Drizzle for schema and SQL migrations, with migrations run through direct Railway/Neon Postgres URLs
  outside the Worker runtime.
- Shared `@arcane/*` packages for auth, embed, billing, app shell, Platform API, logging,
  notifications, and reusable UI.

Use Next.js only when the app needs Next-specific behavior such as App Router rendering,
Cloudflare Pages/OpenNext hosting, or a website-like surface.

Before starting app #2, harden reusable Duplicator patterns into shared packages or
`@arcane/bigcommerce-app-kit`:

- standard Hono route groups for lifecycle, billing, internal, health, and readiness routes
- cookieless-only auth/session helpers
- Cloudflare Workers app factory helpers
- Hyperdrive runtime database helpers
- R2 artifact storage helpers
- app config injection for Vite-served HTML
- protected-route session resolver
- request ID middleware and propagation
- shared `CRON_SECRET` internal cron guard
- shared JSON and error response conventions
- OAuth state generation, hashed persistence, expiry, and one-time replay protection
- app manifest and feature registry helpers
- typed env contracts and `.env.example` generation
- standards evidence schema and `docs/standards.evidence.json` generation
- billing catalog DSL and plan validation
- protected action route guards
- manifest-declared webhook registration, delivery, idempotency, dead-lettering, admin replay, and
  validation evidence
- shared BigCommerce client/content/action APIs for transport, normalization, safe mutations,
  billing actions, lifecycle actions, and repair/resync operations
- BigCommerce sandbox/test-kit fixtures
- generated route/env/feature/billing docs
- `pnpm validate:app <name>`
- generated day-one readiness docs and evidence validation
- shared entitlement decisions for feature gates, channel access, quotas, and upgrade prompts
- shared job primitives for long-running workflows, progress, retries, and failure metadata
- shared audit/AppEvent fields and naming conventions
- shared admin/repair panel conventions for diagnostics and audited support actions
- Platform API outbox route helpers

## Minimum Files To Create

```
apps/<name>/
  CLAUDE.md                      # app-specific Claude instructions
  AGENTS.md                      # app-specific agent instructions
  package.json
  arcane.app.config.ts
  wrangler.jsonc
  vite.config.ts
  vite.server.config.ts
  tsconfig.json
  tsconfig.hono.json
  context/session.tsx
  context/app-shell.tsx
  lib/auth.ts
  lib/db.ts
  lib/db-runtime.ts
  lib/storage.ts
  lib/platform.ts
  lib/platform-sync.ts
  lib/logger.ts
  lib/events.ts
  lib/entitlements.ts
  lib/jobs.ts
  lib/bigcommerce-actions.ts
  lib/env.ts
  lib/features.ts
  lib/billing/catalog.ts
  src/server/index.ts
  src/server/app.ts
  src/server/native-api-routes.ts
  src/server/internal-routes.ts
  src/server/jobs-routes.ts
  src/server/admin-routes.ts
  src/client/main.tsx
  src/client/App.tsx
  src/client/features/layout.tsx
  src/db/schema.ts
  drizzle/
  .env.example
  docs/index.md                  # app doc index
  docs/overview.md               # feature areas, plan tiers, key files
  docs/bigcommerce-standards-checklist.md
  docs/standards.evidence.json
  docs/readiness/qa-matrix.md
  docs/readiness/support-operations.md
  docs/readiness/legal-privacy-compliance.md
  docs/readiness/security-questionnaire.md
  docs/readiness/release-management.md
  docs/readiness/marketplace-reviewer-package.md
  docs/readiness/disaster-recovery.md
  docs/readiness/enterprise-readiness.md
  docs/rebuild/index.md          # app-specific rebuild contracts
  docs/progress/current-task.md  # current task state (update after every task)
```

## CLAUDE.md / AGENTS.md Template

App-level instruction files should:

1. Start with: "You are in `apps/<name>/`. Knowledge is at `../../knowledge/`."
2. List read-first order: `../../knowledge/architecture.md`, `../../knowledge/working-rules.md`
3. Provide a task-filtered knowledge table — load only what the current task needs
4. List app-specific commands, env vars, and constraints
5. Point to `docs/` for product docs

Reference `apps/duplicator/CLAUDE.md` and `apps/duplicator/AGENTS.md` as the current templates.

## Add To Root Workspace

Add a dev script to the root `package.json`:

```json
"dev:<name>": "pnpm --filter <name> dev"
```

Add a one-page app summary at `knowledge/apps/<name>.md` for cross-app context.

## Generator Commands

Future apps should be created through generator commands:

```bash
pnpm create:app <name> --template embedded-bc
pnpm create:feature <featureKey> --app <name>
pnpm create:billing-plan <planKey> --app <name>
pnpm validate:app <name>
```

The generated app must run before product code is added.

## Build Order

1. Fill `arcane.app.config.ts`.
2. Generate embedded shell, providers, docs, env examples, and route scaffolds.
3. Auth/session lifecycle, cookieless-only with OAuth state replay protection.
4. Health/readiness, request IDs, logging, and error reporting.
5. Feature registry, typed env contract, and entitlement stubs.
6. Platform API lifecycle sync.
7. Internal admin/repair diagnostics, disabled or protected by default.
8. Job route scaffold if long-running workflows are expected.
9. Shared BigCommerce client/content/action API wiring.
10. First product slice composed from shared BigCommerce actions and protected route guards.
11. Plan/billing through the billing catalog DSL if needed — see billing setup below.
12. History/logging/events if needed.
13. App-local docs, generated docs, and rebuild docs.
14. Complete the app's BigCommerce standards checklist with evidence or not-applicable reasons.
15. Complete generated `docs/standards.evidence.json`.
16. Complete generated `docs/readiness/` day-one evidence files for launch-blocking categories.
17. Run `pnpm validate:app <name>`.

## Day-One Readiness Requirement

Every generated app must include day-one readiness docs before product code is treated as
launch-ready. These docs are not a later operations backlog; they are part of the initial app
contract.

Required generated files:

```txt
docs/readiness/qa-matrix.md
docs/readiness/support-operations.md
docs/readiness/legal-privacy-compliance.md
docs/readiness/security-questionnaire.md
docs/readiness/release-management.md
docs/readiness/marketplace-reviewer-package.md
docs/readiness/disaster-recovery.md
docs/readiness/enterprise-readiness.md
```

The app validator should fail when launch-blocking readiness items are missing, Marketplace
submission evidence is missing, legal/privacy/support links are absent, security questionnaire
evidence is incomplete, restore evidence is missing, or not-applicable decisions lack
product-specific reasons.

## Platform API Lifecycle Sync

Every BigCommerce app should register install/load/uninstall state through Platform API. The
app-local database remains the operational source for the app, but Platform API owns cross-app
store metadata and subscription snapshots.

**Package and config setup:**

1. Add `@arcane/platform-client` as a workspace dependency.
2. Add optional env vars to `.env.example` and app instructions:
   - `PLATFORM_API_URL=http://localhost:4020`
   - `PLATFORM_API_TOKEN=`

**Files to create** (adapt from `apps/duplicator/lib/platform.ts` and related helpers):

| File | What to copy | What to change |
|---|---|---|
| `lib/platform.ts` | Platform client factory and store/app helpers | `APP_SLUG` and `APP_NAME` |
| `lib/platform-sync.ts` | outbox processing and sync enqueue helpers | app-specific event payloads |

**Route wiring:**

1. In the Hono auth route, enqueue or call install sync after local session persistence succeeds.
2. In the Hono load route, enqueue or call load sync after local session verification succeeds.
3. In the Hono uninstall route, enqueue or call uninstall sync after local uninstall cleanup.
4. Add an internal outbox flush route protected by the shared `CRON_SECRET` guard.
5. Keep Platform API failures non-fatal so BigCommerce lifecycle callbacks still succeed locally.

**Backfill requirement:**

Existing apps need a one-time script that reads app-local install and billing records and calls
Platform API through `@arcane/platform-client`. Do not connect backfill scripts directly to the
Platform DB.

## Billing Setup (if the app has paid plans)

Read `knowledge/bigcommerce/unified-billing-api.md` in full before writing any billing code.

**Files to create** (adapt from `apps/duplicator/lib/services/billing/` and shared billing packages):

| File | What to copy | What to change |
|---|---|---|
| `lib/services/billing/bigcommerce.ts` | Entire file verbatim | GraphQL query fields only if you need different subscription fields |
| `lib/services/billing/client.ts` | Interface only | None |
| `lib/services/billing/subscription.ts` | `mapBillingProductLevelToTier`, `mapSubscriptionStatus`, `selectActiveSubscription` | Tier names if your tiers differ |
| `lib/services/billing/reconcile.ts` | `syncPlanFromSubscription`, `syncPlanFromWebhookPayload` | Nothing unless your Plan DB shape differs |
| `types/billing.ts` | `BillingCheckout`, `BillingCheckoutItemInput`, `BillingSubscription` | None |
| Hono billing routes | Shared `@arcane/billing-routes` route composition | app catalog, persistence, notification hooks |

**Critical invariants — never break these:**

1. `createCheckout` must use the `items` array format with namespaced IDs — see `unified-billing-api.md`
2. `listSubscriptionsByStore` filters must use `toScopeId()` and `toProductId()` — raw IDs are silently ignored
3. `scopeId` stored in the app DB must be the **raw store hash** — use `extractStoreHash()` when mapping subscription responses
4. `productLevel` filter must use `!== undefined` — empty string `""` is valid and must not be dropped
5. `BC_APPLICATION_ID` must be the **numeric** app ID, not an arbitrary string

**Environment variables** — copy the billing block from `apps/duplicator/.env.example` into the new app's `.env.example`.

When the billing catalog DSL is available, define paid plans with `defineBillingCatalog()` and use
generated validation for product-level aliases, quote math, entitlement matrix output, pricing UI
data, and annual/monthly interval support.

**Test server** — set `BC_UNIFIED_BILLING_API_URL=http://localhost:4010` to develop against `apps/billing-server/` instead of the real BC API.

## Minimum Production-Ready Checklist

- Server-side auth for every protected route
- No client exposure of BC access token
- Uninstall behavior explicitly decided
- Env vars documented in `.env.example`
- Env vars defined through a typed env contract
- `build` and `migrate` are separate tasks; build does not apply migrations
- At least one validation path for core business logic
- `arcane.app.config.ts` exists and validates
- Feature registry entries have docs and tests
- Billing catalog DSL validates product levels, features, intervals, and quote math when billing is enabled
- Logging for install/auth/billing/webhook failures
- Request ID middleware and propagation to logs, Sentry, Platform API, and responses
- BigCommerce calls go through shared action APIs where possible.
- BigCommerce mutation actions use validation, restore/safety guards, idempotency where possible,
  redacted logs, and request IDs.
- Entitlement decisions enforced server-side for paid features, channels, and quotas
- App events include request ID, actor, operation, status, and redacted metadata
- Health and readiness routes
- Internal cron routes protected by `CRON_SECRET`
- Admin/repair routes protected by internal auth or explicit allowlists
- BigCommerce test-kit coverage for success, failure, missing entity, deleted entity, and rate-limit scenarios
- Generated docs are current
- `pnpm validate:app <name>` passes
- BigCommerce Marketplace standards checklist is complete for required and conditional items
- `docs/standards.evidence.json` validates and evidence paths exist
- `docs/readiness/` day-one evidence exists for QA, support, legal/privacy, security
  questionnaire, release management, Marketplace reviewer package, disaster recovery, and
  enterprise posture
- Launch-blocking readiness items are passed or explicitly not applicable with product-specific
  reasons
- Manifest-declared webhooks have registration, verified delivery, idempotency, dead-letter,
  admin replay, tests, and evidence
- OAuth state expiry and replay tests pass
- Tenant-owned repositories require tenant scope and R2 object ownership checks pass
- App-local docs in `docs/` plus references to shared knowledge
