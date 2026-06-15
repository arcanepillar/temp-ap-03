# Plug-And-Play App Platform

- Scope: `workspace-shared`
- Status: `proposed`
- Last reviewed: `2026-06-13`
- Canonical sources: `apps/duplicator/docs/rebuild/monorepo-foundation.md`, `knowledge/bootstrap/new-bigcommerce-app.md`

## Purpose

The monorepo should make app #2 feel generated, validated, and contract-driven. A future app
should not start by copying Duplicator files. It should start from a typed manifest, generated
runtime shell, shared BigCommerce actions, shared billing/entitlement contracts, and preflight
validation.

## App Manifest

Every embedded app should define its shape in `arcane.app.config.ts`.

Example:

```ts
import { defineBigCommerceApp } from "@arcane/bigcommerce-app-kit/config"

export default defineBigCommerceApp({
  slug: "duplicator",
  name: "Page Duplicator",
  packageName: "@arcane/duplicator",
  port: 3010,
  stack: "cloudflare-hono-vite-react",
  bigcommerce: {
    scopes: ["store_v2_content", "store_v2_information"],
    callbacks: {
      auth: "/api/auth",
      load: "/api/load",
      uninstall: "/api/uninstall",
      removeUser: "/api/removeUser",
    },
    webhooks: [
      {
        key: "billing.subscription.updated",
        scope: "store/subscription/updated",
        route: "/api/webhooks/bigcommerce",
        required: true,
      },
    ],
  },
  billing: {
    enabled: true,
    catalog: "./lib/billing/catalog.ts",
    plans: ["free", "starter", "pro", "plus"],
  },
  features: ["duplicate", "layouts", "history", "restore", "billing"],
  platform: {
    sync: true,
    cmsContent: true,
    notifications: true,
  },
  operations: {
    requestIds: true,
    adminRepair: true,
    jobs: true,
    appEvents: true,
    apiContracts: true,
    metrics: true,
    perStoreRateLimits: true,
  },
  readiness: {
    standardsEvidence: true,
    dayOneReadiness: true,
    supportRunbooks: true,
    legalPrivacy: true,
    securityQuestionnaire: true,
    marketplaceReviewerPackage: true,
    releaseManagement: true,
    enterpriseHooks: true,
  },
  hosting: {
    runtime: "cloudflare-workers",
    databaseRuntime: "hyperdrive",
    initialDatabaseProvider: "railway-postgres",
    laterDatabaseProvider: "neon-postgres",
    objectStorage: "r2",
  },
})
```

The manifest should drive:

- app name, slug, package name, port, and service name
- Cloudflare Worker name, routes, and bindings
- Hyperdrive binding name and provider metadata
- R2 bucket binding and artifact key prefixes
- Railway Postgres initial provider checklist
- Neon Postgres migration checklist
- generated route groups
- `.env.example`
- BigCommerce Developer Portal callback checklist
- webhook registration, delivery, replay, and diagnostics checklist
- billing setup and plan validation
- feature registry
- entitlement keys
- nav and route metadata
- app event names
- admin/repair modules
- generated docs
- generated standards evidence file
- generated day-one readiness evidence files
- preflight validation
- API contract generation
- metrics configuration
- per-store BigCommerce rate/backpressure policy

## Config-Driven Generator

Add internal commands:

```bash
pnpm create:app <name> --template embedded-bc
pnpm create:feature <featureKey> --app <name>
pnpm create:billing-plan <planKey> --app <name>
pnpm validate:app <name>
```

`pnpm create:app` should generate:

- Cloudflare Worker entry and Hono app factory
- Vite React shell
- app manifest
- app-local `AGENTS.md` and `CLAUDE.md`
- `.env.example` from typed env contract
- `wrangler.jsonc` with Worker, Hyperdrive, R2, and optional cron bindings
- Drizzle starter schema
- Drizzle migration script conventions that use direct Railway/Neon Postgres URLs outside
  Hyperdrive
- explicit build/migrate script separation
- lifecycle routes: auth, load, logout, uninstall, remove-user
- OAuth state model and replay-protection tests
- webhook receiver, registration helper, delivery ledger scaffold, admin replay route, and tests
  when webhooks are declared
- health/readiness routes
- internal cron route guard
- Platform API outbox route scaffold
- admin/repair shell
- job route scaffold
- generic `POST /api/jobs` contract with `kind`-based handler registration
- API contract scaffold
- typed client fetcher scaffold
- metrics scaffold
- per-store BigCommerce limiter scaffold
- R2 artifact storage scaffold
- Railway Postgres setup checklist and Neon migration notes
- feature registry starter
- entitlement starter
- AppEvent starter
- rebuild docs and app docs
- standards evidence schema and `docs/standards.evidence.json`
- day-one readiness templates under `docs/readiness/`
- Marketplace submission runbook template
- unit/integration/browser test stubs

Generated apps must run before product code is added.

## Feature Registry

Each app feature should register its operational contract in code.

Feature definition fields:

- `key`
- `route`
- `label`
- `navGroup`
- `requiredPlan`
- `requiredEntitlements`
- `requiresChannel`
- `apiRoutes`
- `events`
- `docs`
- `adminDiagnostics`
- `tests`

Example:

```ts
export const duplicateFeature = defineFeature({
  key: "duplicate",
  route: "/duplicate",
  label: "Duplicate",
  requiredPlan: "free",
  requiresChannel: true,
  events: ["duplication.started", "duplication.completed", "duplication.failed"],
  apiRoutes: ["/api/bc/duplicate", "/api/bc/channels", "/api/bc/entities"],
  docs: "./docs/rebuild/pages-and-features.md#page-duplicate",
})
```

The feature registry should power:

- navigation
- route gates
- UI disabled states
- entitlement tests
- generated docs
- support diagnostics
- event coverage checks
- API contract coverage checks
- admin diagnostic module registration
- metrics operation naming

`pnpm validate:app <name>` should fail if a feature declares a route without a route gate, a route
gate without a catalog entitlement, an event without a metadata schema, or an API route without a
request/response contract.

## Day-One Readiness Generation

Generated apps should start with the full readiness package, even before product code exists. This
keeps legal, support, security, Marketplace, and release requirements visible while implementation
decisions are still easy to change.

`pnpm create:app` should generate:

- `docs/readiness/qa-matrix.md`
- `docs/readiness/support-operations.md`
- `docs/readiness/legal-privacy-compliance.md`
- `docs/readiness/security-questionnaire.md`
- `docs/readiness/release-management.md`
- `docs/readiness/marketplace-reviewer-package.md`
- `docs/readiness/disaster-recovery.md`
- `docs/readiness/enterprise-readiness.md`

The readiness generator should prefill each file from the app manifest, billing catalog, feature
registry, webhook declarations, job declarations, env contract, and Marketplace metadata. Unknown
items should be marked `blocked`, not silently omitted. Not-applicable items must include a
product-specific reason.

`pnpm validate:app <name>` should fail when:

- a launch-blocking readiness item is blocked
- Marketplace submission is attempted with blocked Marketplace evidence
- a required readiness category is missing
- legal/privacy/support links are missing for a Marketplace-bound app
- reviewer package fields are empty
- security questionnaire evidence is missing
- release, rollback, DR, or restore evidence is missing
- enterprise hooks are not documented as supported, deferred, or not applicable

## Typed API Contracts

Every generated app should define route contracts before client hooks call those routes. Use a
schema-first contract layer, such as Zod-backed helpers, to keep Hono handlers, React fetchers,
generated docs, and tests aligned.

Each API contract should define:

- method and path
- auth requirement
- feature key and operation name
- request params, query, and body schemas
- success response schema
- standard error envelope
- AppEvent/audit behavior when relevant
- generated client fetcher name

The contract layer should generate or validate:

- server-side request parsing
- typed client fetchers
- internal OpenAPI or route reference docs
- contract tests
- redaction metadata for sensitive fields

Client code should call generated fetchers or thin wrappers around them. Hand-written fetch calls
should be treated as exceptions and caught by validation where possible.

## Typed Env Contracts

Add `@arcane/env` or app-kit env helpers so env validation, docs, and generated examples share one
source of truth.

Example:

```ts
export const envContract = defineAppEnv({
  required: {
    CLIENT_ID: "BigCommerce app client ID",
    CLIENT_SECRET: "BigCommerce app client secret",
    AUTH_CALLBACK: "Public app auth callback URL",
    JWT_KEY: "App session signing secret",
    TOKEN_ENCRYPTION_KEY: "Access-token encryption key",
    DATABASE_URL: "App database connection URL",
  },
  optional: {
    PLATFORM_API_URL: "Shared Platform API URL",
    PLATFORM_API_TOKEN: "Shared Platform API service token",
    RESEND_API_KEY: "Transactional email API key",
    SENTRY_DSN: "Sentry project DSN",
    CRON_SECRET: "Internal cron bearer secret",
  },
})
```

The env contract should generate:

- `.env.example`
- runtime validation
- Cloudflare Worker variable and secret checklist
- Hyperdrive binding checklist
- Railway direct database URL checklist for migrations/admin tooling
- Neon direct database URL checklist for later migration
- R2 binding checklist
- docs table
- preflight checks
- redaction/scrubber field list

Provider-shaped env fields:

```ts
export const providerContract = defineProviderEnv({
  runtime: "cloudflare-workers",
  databaseRuntime: "hyperdrive",
  initialDatabaseProvider: "railway-postgres",
  laterDatabaseProvider: "neon-postgres",
  objectStorageProvider: "r2",
  workerBindings: ["HYPERDRIVE", "APP_ARTIFACTS_R2"],
  migrationEnv: ["DATABASE_URL", "DIRECT_DATABASE_URL"],
})
```

Runtime code should receive database access from the Hyperdrive binding. Migration and backup
commands should use direct Railway or Neon Postgres URLs outside the Worker runtime.

## Billing Catalog DSL

Billing should be app-specific but described through a shared DSL.

Example:

```ts
export const catalog = defineBillingCatalog({
  currencyCode: "USD",
  plans: {
    starter: {
      label: "Starter",
      productLevel: "starter",
      monthlyPriceCents: 1900,
      annualPriceCents: 19000,
      includedChannels: 1,
      extraChannelPriceCents: 950,
      features: ["history", "restore"],
    },
  },
})
```

The catalog should generate or validate:

- entitlement matrix
- quote math
- checkout item payloads
- annual/monthly interval options
- BigCommerce product-level mappings
- pricing UI data
- Platform API subscription snapshots
- plan gate tests

## Route Guard Middleware

Add a shared route/action guard that combines auth, app session resolution, entitlements, request
IDs, JSON errors, AppEvent logging, and support diagnostics.

Example:

```ts
app.post(
  "/api/layouts/import",
  protectedAction({
    feature: "layouts",
    channelParam: "destinationChannelId",
    event: "layout.imported",
    handler: importLayoutHandler,
  }),
)
```

The guard should:

- resolve session and store membership
- load encrypted access token server-side
- enforce feature and channel entitlement decisions
- attach request ID to logs, AppEvent, BigCommerce calls, and response headers
- normalize JSON/error responses
- hide sensitive data from logs
- expose support-safe diagnostics for admin/repair tools

## Shared Job Runtime

Generated apps should include a DB-backed job runtime before product-specific bulk workflows are
added. App code should provide job handlers; the shared runtime should own lifecycle behavior.

The job runtime should standardize:

- `Job` and `JobStep` state names
- leases and worker heartbeats
- attempt counters and retry policy
- cancellation and pause states
- per-store concurrency controls
- idempotency keys
- progress response shape
- support-safe failure codes
- admin retry and cancel contracts
- internal worker route guard

Bulk workflows should be exposed through job creation and polling APIs rather than browser-owned
loops.

## Per-Store BigCommerce Backpressure

Every generated app should route BigCommerce calls through a shared per-store limiter. The limiter
should apply to direct user requests and background job workers.

The limiter should handle:

- read retry policy
- write retry policy
- `Retry-After` and rate-limit headers
- per-store write concurrency caps
- job worker throttling
- visible delayed job states
- metrics for rate-limit pressure

Apps can tune limits by operation, but they should not hand-roll retry loops in product handlers.

## Metrics Layer

Add shared metric names and emitters so operational dashboards are consistent across apps.

Baseline metrics:

- install/load success and failure rate
- no-cookie launch success rate
- bearer-auth success and failure rate
- protected action latency and error rate
- BigCommerce API latency, error rate, and rate-limit count
- job queue age, duration, retry count, and failure rate
- billing checkout return delay and webhook processing delay
- PlatformSync pending age and dead-letter count
- notification send and failure count

Metric labels must be low-cardinality and non-sensitive. Good labels include app slug, route,
operation, environment, plan tier, billing status, BigCommerce API area, job kind, and status. Do
not use emails, tokens, checkout URLs, full payload IDs, or raw store/user data as labels.

## BigCommerce Test Kit

Add a shared BigCommerce sandbox/scenario test kit for repeatable app tests.

Suggested location:

```txt
apps/bigcommerce-sandbox/
packages/bigcommerce-test-kit/
```

It should fake:

- install, load, uninstall, and remove-user callbacks
- no-cookie embedded launch
- expired or invalid signed payloads
- channels
- pages
- products, categories, brands, and blog posts
- widgets and regions
- widget templates
- Page Builder links
- deleted or missing entities
- failed BigCommerce responses
- rate limits
- billing subscriptions
- webhook payloads
- checkout return flows
- Platform API delay or failure

Use it for unit, integration, and Playwright tests so new apps can validate core workflows without
a live BigCommerce store for every scenario.

## Shared Admin Console And Repair Modules

Admin/repair should use a shared console shell with modular app-provided diagnostics and repair
modules.

Base modules:

- store lookup
- install diagnostics
- auth/session repair
- billing timeline
- billing repair
- Platform outbox replay
- BigCommerce store resync
- app events viewer
- notification retry
- job inspector

Repair actions must be:

- protected by internal auth or explicit allowlists
- audited through AppEvent
- request-ID linked
- redacted
- app-specific when they mutate product data

The shared shell should standardize internal auth, request ID search, pagination, redaction,
confirmation flows, audit logging, and support-safe response shapes.

## App Validation

Add `pnpm validate:app <name>`.

Validation should check:

- app manifest exists and is typed
- required env vars are documented
- BigCommerce callback URLs are documented
- BigCommerce scopes are declared
- route groups are registered
- health and readiness routes exist
- lifecycle routes exist
- API routes have typed contracts and generated client fetchers
- OAuth state storage, expiry, one-time use, and replay tests exist
- feature routes have route gates
- feature route gates map to catalog entitlements when billing is enabled
- billing product levels are mapped when billing is enabled
- feature registry entries have docs and tests
- feature events have metadata schemas
- entitlement keys match plan catalog features
- admin/repair modules are protected
- BigCommerce Marketplace standards checklist exists and required items have evidence or explicit
  not-applicable reasons
- `docs/standards.evidence.json` exists, validates, and all evidence paths exist
- `docs/readiness/` exists with QA, support, legal/privacy, security questionnaire, release,
  Marketplace reviewer, disaster recovery, and enterprise posture evidence
- launch-blocking readiness items pass or include approved not-applicable reasons
- Marketplace-blocking readiness items pass before submission
- manifest-declared webhooks have route contracts, registration code, signature verification tests,
  idempotency strategy, dead-letter behavior, admin replay, and standards evidence
- tenant-owned repositories require tenant scope and R2 object keys include app/store ownership
- build and migrate tasks are separate and no build script applies migrations
- metrics operation names are registered for protected actions and jobs
- BigCommerce calls go through approved action/client packages with rate-limit handling
- package imports use public exports
- app does not call raw BigCommerce transport outside action packages except in allowed adapters
- generated docs are up to date

## Generated Docs

Keep human-written docs for behavior and decisions, but generate repetitive reference sections from
contracts:

- route inventory
- env var table
- feature registry
- feature gates
- billing plans
- BigCommerce callback URLs
- BigCommerce scopes
- event names
- Platform sync event types
- cron routes
- admin repair modules
- test coverage checklist
- BigCommerce Marketplace standards checklist
- standards evidence file
- webhook lifecycle reference
- Marketplace submission evidence checklist

Generated docs should be committed or checked in CI so drift is visible.

## Plug-And-Play Rule

A new app is not ready for product work until these commands pass:

```bash
pnpm --filter <app> build
pnpm --filter <app> test
pnpm validate:app <app>
```

The generated app should already have install/load/uninstall, health/readiness, app shell, typed
env validation, request IDs, route guards, feature registry, entitlement stubs, BigCommerce action
client wiring, admin repair shell, and docs before feature-specific code starts.
