# Monorepo Foundation

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-06-13`
- Canonical sources: `packages/*`, `apps/duplicator/**`, `knowledge/bootstrap/new-bigcommerce-app.md`

## Strategy

Duplicator is app #1 in a BigCommerce-only app monorepo. The rebuild should optimize for
monorepo-first development for the next 6-12 months, not immediate extraction into separate
repositories.

That means:

- apps and shared packages live together in one pnpm workspace
- shared code is extracted into `packages/*` as soon as a second app would need it
- apps consume shared code through package exports, not relative cross-app imports
- package APIs are treated as real internal contracts even while packages remain private
- packages should be publish-ready, but publishing is not required before app #2

Separate-repo extraction remains a future option. It should not drive day-one architecture more
than clear package boundaries, buildable packages, and stable public exports.

## Default Embedded App Stack

Use Hono + Vite + React on Cloudflare Workers as the default stack for embedded BigCommerce admin
apps.

Default app shape:

- Cloudflare Worker running Hono for lifecycle routes, API routes, static asset serving, health,
  readiness, and internal cron endpoints
- Vite React SPA for merchant-facing embedded UI
- Cloudflare Hyperdrive for runtime Postgres access
- Railway Postgres as the initial app-local operational database provider
- Neon Postgres as the later app-by-app upgrade path for successful or higher-risk apps
- Cloudflare R2 for restore snapshots, layout exports, job artifacts, debug bundles, and large
  generated files
- Drizzle for schema, SQL migrations, and Worker-compatible runtime database access
- shared `@arcane/*` packages for auth, embed, billing, UI, app shell, Platform API, logging,
  error reporting, notifications, and reusable helpers

Use Next.js only when an app has a clear reason to need Next-specific features, such as App Router
server rendering, Cloudflare Pages/OpenNext hosting, or a website-like surface. Do not default to
Next.js for embedded admin apps just because old bootstrap docs mention it.

## Duplicator As Reference App

Duplicator should be hardened before app #2 copies its patterns.

Reference responsibilities:

- prove install, load, uninstall, remove-user, logout, and session repair flows
- prove cookieless-only embedded auth
- prove Unified Billing checkout, return, webhook, schedule-change, cancellation, and pending
  checkout recovery
- prove shared BigCommerce client/content/action APIs for channels, content entities, widgets,
  safe mutations, billing actions, and lifecycle actions
- prove manifest-driven app generation through `arcane.app.config.ts`
- prove typed env contracts, feature registry, billing catalog DSL, route guards, generated docs,
  and app validation
- prove shared entitlement decisions for plan gates, channel access, quota limits, and upgrade
  prompts
- prove Platform API outbox sync for install, uninstall, channel snapshots, subscription snapshots,
  billing events, and usage summaries
- prove optional CMS app content and campaign eligibility filtering
- prove optional Resend/Brevo notification side effects
- prove app events, usage rollups, logs, Sentry, health, readiness, and cron endpoints
- prove job primitives for long-running duplication/import/restore workflows
- prove internal admin/repair diagnostics and audited support actions
- prove shared app shell, UI primitives, plan/channel state, and route-level feature gates
- prove Cloudflare Workers runtime, Hyperdrive to Railway Postgres, R2 artifact storage, and the
  documented Railway-to-Neon migration path

Future apps should start from Duplicator's hardened foundation, not from ad hoc route wiring.

## Planned `@arcane/bigcommerce-app-kit`

Create a shared helper package or equivalent shared layer once Duplicator's patterns stabilize.
The package name can change, but the boundary should stay clear: compose existing packages and
standardize app wiring without owning product-specific behavior.

Because this is a new app, treat app-kit as an initial architecture target rather than a later
cleanup project. Duplicator can still implement pieces app-locally first, but the contracts should
be designed so they move into app-kit without changing product behavior.

Suggested ownership:

- Hono-on-Workers app factory conventions for API-first route registration and Vite SPA fallback
- standard health and readiness routes
- runtime config injection into Vite HTML
- internal cron guard using `CRON_SECRET`
- request ID middleware and response header propagation
- structured request logging and route operation naming
- metrics hooks for auth, API, billing, jobs, BigCommerce calls, and outbox processing
- protected-route/session helper that delegates to `@arcane/bigcommerce-auth`
- standard JSON and error response helpers
- typed API contract registration for request validation, response typing, generated clients, and
  internal route docs
- manifest/config reader for generated Hono/Vite apps
- typed env contract validation and runtime config exposure
- feature registry registration helpers
- protected action/route guard wrappers
- Platform API outbox route helpers
- shared DB-backed job runtime conventions, leases, progress response shapes, retry metadata,
  cancellation, idempotency keys, per-store concurrency, and internal worker guards
- shared admin console shell conventions for diagnostics, job inspection, billing/session repair,
  outbox replay, notification attempts, and audited support actions
- shared audit/AppEvent conventions for request ID linkage, actor, operation, status, and redacted
  metadata
- per-store BigCommerce rate-limit and backpressure helpers for read retries, write retries,
  retry-after handling, and worker throttling
- common lifecycle route wiring for auth, load, logout, uninstall, and remove-user
- OAuth state generation, hashed persistence, expiry, and one-time replay protection
- manifest-declared webhook registration, delivery, dead-letter, replay, and diagnostics
- Sentry/logger startup and shutdown conventions
- Hyperdrive runtime database binding helpers and provider metadata diagnostics
- R2 artifact storage helpers for snapshots, exports, job artifacts, and debug bundles
- standards evidence schema and generated `docs/standards.evidence.json`
- day-one readiness templates and generated `docs/readiness/` evidence files

Must not own:

- app-specific Drizzle schema and SQL migrations
- BigCommerce product service logic
- billing catalog and feature entitlements
- app-specific entitlement matrix values, prices, and quotas
- app-specific job worker logic
- page components and feature workflows
- app-specific event type schemas
- app-specific repair actions that mutate product data
- CMS placement decisions
- product copy or docs

## Shared BigCommerce Action API Layer

Build shared BigCommerce APIs in layers so future apps do not hand-write transport, retries,
normalization, mutation safety, and logging in each product route.

Recommended package boundaries:

```txt
packages/
  app-config/                typed app manifest, feature registry, generated docs helpers
  env/                       typed env contracts, runtime validation, env docs generation
  app-validator/             validate:app checks, standards evidence, drift checks
  bigcommerce-client/        raw authenticated BigCommerce REST/GraphQL client
  bigcommerce-content/       channels, pages, widgets, regions, templates, entities
  bigcommerce-actions/       safe server-side business actions
  bigcommerce-test-kit/      fake BigCommerce APIs, fixtures, and webhook payloads
  api-contracts/             route schemas, typed clients, OpenAPI/internal docs
  metrics/                   shared app metrics names, dimensions, and emitters
  webhooks/                  webhook registration, delivery, idempotency, replay contracts
  jobs/                      shared job states, leases, retries, and progress contracts
  storage/                   R2 artifact storage, metadata, retention helpers
  db-runtime/                Hyperdrive/Postgres runtime adapters and provider diagnostics
  billing-catalog/           shared billing catalog DSL and plan validation
  entitlements/              feature/channel/quota decisions
  bigcommerce-app-kit/       Hono lifecycle/session/request wiring
```

Layer ownership:

- `@arcane/app-config`: `arcane.app.config.ts` schema, `defineBigCommerceApp()`,
  feature registry helpers, generated docs helpers, and app validation inputs.
- `@arcane/env`: typed env contracts, `.env.example` generation, runtime validation, Railway
  checklist output, and redaction field discovery.
- `@arcane/app-validator`: `pnpm validate:app <name>` checks for manifest, env, routes,
  protected guards, generated docs, standards evidence, webhook lifecycle, tenant isolation, and
  build/migrate separation.
- `@arcane/bigcommerce-client`: auth headers, request IDs, retries, timeout policy, rate-limit
  behavior, typed errors, and redacted logging.
- `@arcane/bigcommerce-content`: normalized channel, entity, page, region, widget, widget template,
  and Page Builder link helpers.
- `@arcane/bigcommerce-actions`: reusable server-side actions such as fetch snapshot, create page,
  validate widget-template compatibility, dry-run mutation, create restore point, publish region
  changes, retry safe failures, and log action results.
- `@arcane/bigcommerce-test-kit`: fake BigCommerce channels, pages, widgets, regions, templates,
  rate limits, failures, billing subscriptions, webhook payloads, and browser launch fixtures for
  repeatable tests.
- `@arcane/api-contracts`: route schema definitions that generate server validation, typed client
  fetchers, internal OpenAPI docs, and contract tests.
- `@arcane/metrics`: shared metric names, dimensions, and emitters for launch success, auth
  failures, API latency, BigCommerce rate limits, job queue age, billing webhook delay, and outbox
  dead letters.
- `@arcane/webhooks`: manifest-declared webhook registration, verified delivery ledger helpers,
  idempotency contracts, replay/admin route contracts, and validation evidence hooks.
- `@arcane/jobs`: shared job states, job-step states, leases, heartbeats, retry policy,
  cancellation, idempotency keys, progress snapshots, and worker route contracts.
- `@arcane/storage`: R2 object-key conventions, signed URL helpers if needed, metadata contracts,
  retention policies, and artifact cleanup helpers.
- `@arcane/db-runtime`: Cloudflare Hyperdrive/Postgres runtime adapters, provider metadata,
  readiness checks, and Railway-to-Neon portability helpers.
- `@arcane/billing-catalog`: `defineBillingCatalog()`, plan interval support, quote math, product
  level validation, entitlement matrix output, and pricing UI data.
- `@arcane/entitlements`: structured feature, channel, quota, and billing-action decisions.
- app code: product workflows such as duplicate, saved layout library, layout import, restore, and
  multi-page copy.

Action groups to harden before app #2:

- channel actions
- content/entity actions
- widget/layout actions
- safe mutation actions
- Unified Billing actions
- store lifecycle actions
- session repair and store resync actions

The shared action layer is internal server-side infrastructure, not a public merchant API. Public
or partner-facing APIs can be designed later from the same contracts if needed.

## Shared Package Boundaries

Share across apps:

- BigCommerce OAuth, signed load verification, app-session issuance, and session resolution
- app manifest schema, feature registry, generated docs helpers, and `validate:app` checks
- typed env contracts, `.env.example` generation, runtime env validation, and redaction metadata
- standards evidence schema, evidence-file validation, and generated Marketplace submission inputs
- provider-shaped environment contracts for Cloudflare Workers bindings, Hyperdrive, Railway
  Postgres direct migration URLs, future Neon direct migration URLs, and R2 buckets
- typed API contract definitions, server validators, generated client fetchers, OpenAPI/internal
  route docs, and contract tests
- low-level BigCommerce REST/GraphQL transport, retries, typed redacted errors, and rate-limit
  behavior
- per-store BigCommerce backpressure, retry-after handling, write concurrency caps, job worker
  throttling, and visible rate-limit states
- normalized BigCommerce channel, content, widget, region, template, and Page Builder link helpers
- reusable BigCommerce action APIs for safe mutations, snapshots, restore points, billing actions,
  lifecycle actions, and repair/resync operations
- embed cookie policy, cookieless launch helpers, frame checks, and trusted-origin helpers
- Unified Billing transport, catalog math, billing route state machine, and subscription selection
- billing catalog DSL, plan/interval validation, product-level mapping checks, and pricing UI data
- entitlement decision framework for plan gates, channel allowlists, quotas, and upgrade prompts
- protected action route guards that combine auth, entitlements, request IDs, AppEvent logging, and
  JSON/error responses
- BigCommerce sandbox/test-kit fixtures and fake server scenarios for unit, integration, and
  browser tests
- manifest-driven webhook registration, verified delivery, idempotency, dead-lettering, replay,
  diagnostics, and standards evidence
- Platform API client and outbox processing pattern
- Cloudflare Workers deployment conventions, Hyperdrive binding conventions, R2 artifact storage
  conventions, and Railway-to-Neon migration runbooks
- notification clients and lifecycle email templates
- structured logger and Sentry adapters
- metrics conventions for launch, auth, API, billing, BigCommerce, jobs, Platform sync, and
  notifications
- DB-backed job state conventions, leases, worker route guard, retry policy, idempotency keys,
  cancellation, per-store concurrency, and progress response shapes
- shared admin console shell conventions, diagnostic module contracts, repair module contracts, and
  audit rules
- app shell channel/plan primitives
- reusable UI primitives
- request ID, internal cron, JSON response, and error response helpers
- OAuth state helpers for install CSRF/replay protection
- tenant-scope helper conventions for repositories and R2 object ownership
- audit/AppEvent base fields, naming conventions, and Platform rollup mapping
- docs templates and app bootstrap guidance

Keep app-specific:

- product workflows and BigCommerce feature service logic
- composition of shared BigCommerce actions into app-specific workflows
- app-local operational tables beyond shared lifecycle concepts
- app-specific database migrations, while provider conventions remain shared
- plan names, prices, entitlements, and product-level aliases
- app manifest values, BigCommerce scopes, callback URLs, and feature list
- app-specific feature matrices and quota numbers
- feature-specific route handlers and UI pages
- job step implementations for product workflows
- feature event names and metadata schemas
- product-specific repair operations
- product docs, public content, and CMS campaign placement rules
- support and repair operations that depend on app-specific data

## Shared Architecture Upgrades For Initial Build

These upgrades should be treated as shared architecture requirements for the first app, not as
Duplicator-only implementation details.

### App Platform Kernel

`@arcane/bigcommerce-app-kit` should become the platform kernel for embedded BigCommerce apps. It
should own middleware order, app context, request IDs, structured logs, Sentry context, route
operation naming, standard route registration, auth bootstrap helpers, protected actions, error
envelopes, health/readiness, admin auth, internal cron guards, and runtime config injection.

The kernel should not own product workflows. It should make it hard for an app to accidentally
register an unguarded protected route, return an unstructured error, skip request ID propagation, or
serve an HTML entry path that breaks cookieless launch.

### Typed API Contracts

Every app route should have a typed contract before React hooks depend on it. Use schema-first
definitions, such as Zod, to generate or validate:

- server request parsing and validation
- response typing
- typed client fetchers
- standard error envelopes
- OpenAPI or internal route docs
- contract tests

This keeps Hono handlers, SWR hooks, generated docs, and tests aligned. It also gives admin tools
and future apps a reliable way to consume shared lifecycle routes.

### DB-Backed Job Runtime

Bulk or long-running workflows should use a shared job runtime from the start. The shared runtime
should define:

- `Job` and `JobStep` states
- leases and heartbeats
- attempt counters and retry policy
- cancellation states
- per-store concurrency controls
- idempotency keys
- progress snapshots
- support-safe failure codes
- admin retry and cancel contracts

App-specific code should provide job handlers and step implementations. The shared runtime should
own scheduling, safety, visibility, and worker route conventions.

### Per-Store Rate Limiter And Backpressure

BigCommerce calls should go through a shared per-store limiter. The limiter should handle:

- read retry policy
- write retry policy
- `Retry-After` and rate-limit headers
- per-store write concurrency caps
- worker throttling
- visible delayed job states
- metrics for rate-limit pressure

Apps should not each invent their own retry loops. BigCommerce backpressure affects billing,
content reads, duplication, import/export, restore, and future apps.

### Scenario Test Kit

`@arcane/bigcommerce-test-kit` should grow into a scenario test kit, not just fixtures. It should
support a fake BigCommerce server or equivalent handlers for:

- install/load/uninstall/remove-user callbacks
- no-cookie embedded launch
- expired or invalid signed payloads
- missing channels, pages, widgets, regions, and widget templates
- deleted resources during a workflow
- rate-limited reads and writes
- transient BigCommerce API failures
- billing checkout return and webhook replay
- Platform API delay or failure

The same scenarios should be usable in package tests, Hono route tests, and browser smoke tests.

### Metrics Layer

Logs and Sentry are not enough for operating multiple apps. Add a shared metrics layer with stable
metric names and dimensions for:

- install/load success and failure rate
- no-cookie launch success rate
- bearer-auth success and failure rate
- protected action latency and error rate
- BigCommerce API latency, error rate, and rate-limit count
- job queue age, job duration, and job failure rate
- billing checkout return delay and webhook processing delay
- PlatformSync pending age and dead-letter count
- notification send/failure count

Metrics should use low-cardinality dimensions such as app slug, route, operation, environment,
plan tier, billing status, BigCommerce API area, job kind, and status. Do not use email addresses,
full URLs, raw payload IDs, or tokens as metric labels.

### Shared Admin Console Shell

Admin and repair tooling should be a shared shell with app-provided modules. The shell should
standardize internal auth, redaction, pagination, request ID search, audit logging, and repair
confirmation flows.

Shared modules should include store lookup, session diagnostics, billing timeline, outbox/dead
letters, job inspector, AppEvent viewer, notification attempts, and repair action history. Apps can
add product-specific modules without changing the admin foundation.

### Feature Registry As Source Of Truth

The feature registry should be the source of truth for feature routes, nav, UI gates, route gates,
plan entitlements, quota checks, events, docs, diagnostics, and tests. A feature should fail
`validate:app` if it has a route without a gate, a gate without a catalog entitlement, an event
without a schema, or docs/tests that are missing.

## Package Hardening Rules

Before app #2, shared packages should be internally consistent:

- every package has an explicit `exports` map
- app code imports only exported package entrypoints
- packages do not import from apps
- build output strategy is consistent and documented
- packages that expose runtime JS build to `dist` unless intentionally source-exported
- package-level `build`, `typecheck`, and relevant `test` scripts exist
- behavior changes are documented as if semver applied, even before publishing
- auth, billing, embed, Platform API, and logging packages have focused tests
- entitlement, job, audit/event, and admin/repair helpers have contract tests before app #2 uses them
- BigCommerce client/content/action packages have contract tests for normalization, redacted errors,
  request ID propagation, retry/idempotency behavior, and safe mutation guardrails
- app-config, env, billing-catalog, route-guard, generated-docs, and validate:app helpers have
  fixture-based tests

Private workspace packages can remain private. They should still behave like publishable packages
so future extraction does not require a rewrite.

## Base App Template

Create a template or generator for future apps once Duplicator is hardened.

Template output:

```txt
apps/<app>/
  AGENTS.md
  CLAUDE.md
  package.json
  vite.config.ts
  vite.server.config.ts
  tsconfig.json
  tsconfig.hono.json
  arcane.app.config.ts
  .env.example
  src/db/schema.ts
  drizzle/
  src/server/index.ts
  src/server/app.ts
  src/server/native-api-routes.ts
  src/server/internal-routes.ts
  src/server/jobs-routes.ts
  src/server/admin-routes.ts
  src/client/main.tsx
  src/client/App.tsx
  src/client/features/layout.tsx
  context/session.tsx
  context/app-shell.tsx
  lib/auth.ts
  lib/db.ts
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
  docs/index.md
  docs/overview.md
  docs/rebuild/index.md
  docs/progress/current-task.md
```

The generated app should run before product code is added. Minimum working behavior:

- health and readiness routes
- install/load/logout/uninstall/remove-user
- embedded shell with launch-required fallback
- session info and plan stub
- typed app manifest
- typed env validation and generated `.env.example`
- feature registry starter
- generated route/env/feature reference docs
- entitlement stub for feature/channel access
- BigCommerce action client wiring for channels, content, widgets, billing, and lifecycle actions
- protected action route guard scaffold
- Platform API outbox hooks disabled when env is absent
- optional notifications disabled when env is absent
- internal admin diagnostics disabled or protected by default
- job route scaffold protected by internal auth
- basic home route
- app-local docs and env file

## Plug-And-Play Contracts

New apps should be generated from contracts, not from copied files.

Required contracts:

- `arcane.app.config.ts`: app slug, name, package name, port, stack, BigCommerce scopes/callbacks,
  billing mode, feature keys, Platform API options, and operations flags.
- Feature registry: route, nav label, required plan, channel requirement, API routes, events, docs,
  diagnostics, and required tests for every feature.
- Env contract: required/optional env vars, descriptions, redaction metadata, runtime validation,
  and generated examples.
- Billing catalog DSL: plan prices, intervals, product levels, included channels, add-on prices,
  and feature keys.
- Route/action guard contract: session resolution, store membership, entitlement enforcement,
  request ID propagation, AppEvent logging, and JSON/error response mapping.
- Admin repair modules: install diagnostics, session repair, billing repair, Platform outbox replay,
  BigCommerce store resync, AppEvent viewer, notification retry, and job inspector.
- Webhook lifecycle: manifest declaration, registration, verified delivery, idempotency,
  dead-lettering, replay, admin diagnostics, and standards evidence for declared webhooks.
- Standards evidence: generated `docs/standards.evidence.json` with evidence paths and
  not-applicable reasons.
- Day-one readiness: generated `docs/readiness/` templates for QA, support operations,
  legal/privacy, security questionnaire, release management, Marketplace reviewer package,
  disaster recovery, and enterprise posture.
- Generated docs: routes, env vars, feature gates, billing plans, event names, cron routes,
  Platform sync types, repair modules, test checklist, and BigCommerce Marketplace standards
  checklist.
- App validation: `pnpm validate:app <name>` fails on missing env docs, callback URLs, scopes,
  feature docs/tests, route groups, billing mappings, unsafe package imports, or raw BigCommerce
  calls outside approved action adapters. It also fails when required Marketplace standards items
  lack evidence or explicit not-applicable reasons, readiness evidence is missing, evidence paths
  are stale, webhook lifecycle requirements are missing, tenant-owned repositories lack scoping, or
  build/migrate separation is violated.

## Future-App Bootstrap Order

1. Generate the app skeleton.
2. Fill `arcane.app.config.ts`.
3. Generate `.env.example`, route docs, feature registry, and app docs from the manifest.
4. Set app slug, app name, package name, port, BigCommerce scopes, callback URLs, and env examples.
5. Add app-specific Drizzle operational tables and SQL migrations.
6. Wire shared BigCommerce client/content/action APIs.
7. Compose first product workflow from shared actions and protected route guards.
8. Add billing catalog if paid.
9. Add feature events and rollup metrics.
10. Add product docs and rebuild docs.
11. Complete the generated BigCommerce Marketplace standards checklist.
12. Complete `docs/standards.evidence.json`.
13. Complete generated `docs/readiness/` evidence files for launch-blocking categories.
14. Run `pnpm validate:app <name>`.
15. Add tests against shared package contracts.

## Non-Negotiable Monorepo Rules

- No app imports code directly from another app.
- No shared package imports app code.
- Shared reusable behavior belongs in `packages/*`.
- Durable cross-app decisions belong in `knowledge/*`.
- App-specific behavior belongs in `apps/<app>/docs/*`.
- Platform API remains optional for app runtime behavior.
- BigCommerce access tokens stay server-side and encrypted at rest.
- Billing, auth, webhook, and entitlement checks remain server-side.
- BigCommerce writes go through shared action APIs where possible, with request IDs, redacted logs,
  entitlement checks, and restore/safety guards.
