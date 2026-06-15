# Recommended Features And Updates

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-06-13`

## Purpose

This document collects improvements that should be included in the initial build unless a specific
launch tradeoff says otherwise. Use it to prioritize work by risk, customer impact, and platform
reuse.

For the full implementation-level app lifecycle foundation, including logging, admin repair,
notifications, audit, jobs, tests, security, and validation, use
[app-lifecycle-platform.md](./app-lifecycle-platform.md). This file keeps the shorter product and
engineering recommendation list.

For production rollout, feature flags, migrations, incident runbooks, backup/restore, key rotation,
webhook replay, rate limits, browser QA, privacy classification, and release gates, use
[production-readiness-and-rollout.md](./production-readiness-and-rollout.md).

## App Lifecycle Update Priority

Use this order for the initial Duplicator build. The goal is to make lifecycle behavior observable
first, then establish cookieless auth, then centralize enforcement before product routes multiply.

1. Request ID middleware.
2. Cookieless-only auth.
3. Shared `protectedAction()` route guard.
4. Billing and outbox lifecycle visibility.
5. AppEvent expansion.
6. Job model for bulk workflows.

## Secondary Improvements To Include In Initial Build

These are not separate v2 items for this new app. Include them in the initial build because they
reduce future drift, make Marketplace submission easier, or prevent invisible support failures.

1. Target architecture contract: keep `target-architecture-contract.md` canonical and update older
   docs when they conflict.
2. Standards evidence: generate `docs/standards.evidence.json` and fail validation when required
   standards lack evidence or not-applicable reasons.
3. Webhook lifecycle: declare webhooks in `arcane.app.config.ts`, then generate registration,
   verified delivery, idempotency, dead-lettering, admin replay, diagnostics, tests, and evidence.
4. OAuth state: add hashed, expiring, one-time state storage and replay tests before OAuth install
   routes ship.
5. Tenant isolation: require `TenantScope` for tenant-owned repositories and app/store prefixes for
   R2 keys.
6. Build/migrate separation: `build` compiles only; `migrate` applies Drizzle migrations with the
   direct Postgres URL.
7. Generic jobs API: use `POST /api/jobs` with `kind`-based handlers, Cloudflare Queues dispatch,
   and DB/cron recovery.
8. Accessibility: test keyboard operation, focus, labels/errors, drag alternatives, contrast,
   browser zoom, and narrow embedded iframe layouts.
9. SLOs and alerts: define thresholds for launch failures, OAuth state rejection spikes, webhook
   dead letters, stale pending checkout, PlatformSync dead letters, job queue age, BigCommerce rate
   limits, and notification failures.
10. Marketplace submission runbook: prepare evidence, blocker review, callback URLs, privacy notes,
    screenshots, support contacts, and post-submission monitoring before submission.

### 1. Request ID Middleware

Add this first because it is low-risk and makes the cookieless rollout, billing recovery, and
BigCommerce mutation debugging easier to trace.

Every Hono request should:

- read or generate `x-request-id`
- attach it to the response headers
- attach it to logger context and Sentry scope
- forward it to BigCommerce API calls and Platform API calls
- include it in AppEvent and audit rows
- preserve it through protected action wrappers and internal cron routes

### 2. Cookieless-Only Auth

Move the embedded app to app-issued bearer sessions. Do not implement production cookie fallback for
the initial app.

Required behavior:

- issue a short-lived app session JWT from verified `/api/load` and `/api/auth` flows
- store only non-secret identity fields in the app session JWT
- update client fetch/SWR helpers to send `Authorization: Bearer <token>`
- make the Hono HTML gate soft enough that a valid BigCommerce launch can render the SPA even when
  cookies are missing
- clear the client-held bearer token on logout
- monitor no-cookie launch success and bearer-auth request counts

Important implementation detail:

- URL fragments such as `#app_session=<jwt>` are not sent to Hono. If the rebuild uses fragment
  bootstrap, the server cannot validate that fragment before serving `index.html`. The HTML entry
  gate must therefore stop requiring a cookie for the initial SPA document, or `/api/load` must use
  a bootstrap HTML response that stores the token before navigating.

### 3. Shared `protectedAction()` Route Guard

Centralize protected route behavior once request IDs and bearer session resolution are stable. Start
with an app-local Hono helper if the shared app-kit package is not ready, then move the stable
contract into `@arcane/bigcommerce-app-kit`.

The guard should own:

- session resolution from bearer token, with verified launch fallback only on launch/bootstrap
  routes
- StoreUser membership verification
- encrypted BigCommerce token loading on the server
- feature, channel, quota, and billing-action entitlement decisions
- request ID propagation
- AppEvent/audit logging
- JSON success and error envelopes
- redaction and support-safe diagnostics

### 4. Billing And Outbox Lifecycle Visibility

Expose invisible stuck states before they become support-only problems.

Billing updates:

- show pending checkout age
- show continue-checkout and clear-checkout actions
- explain why a pending checkout blocks new billing changes
- record billing timeline entries for checkout, return, webhook, scheduled change, cancellation, and
  repair actions

Platform outbox updates:

- add max-attempt handling and a dead-letter state for `PlatformSyncEvent`
- expose failed count, oldest pending age, and dead-letter count through admin diagnostics or a
  support endpoint
- keep `/api/health` process-only; do not make health fail because Platform API is delayed

### 5. AppEvent Expansion

Add request ID to every AppEvent row as a first-class field when the schema supports it. If a
schema migration is deferred, include it in validated metadata until the migration lands.

Add events for:

- `layout.exported`
- `layout.imported`
- `restore.applied`
- `editor.saved`
- `rearrange.saved`
- `multipage.started`
- `multipage.completed`
- `billing.cancelled`
- `billing.scheduled_change`
- support and repair actions

### 6. Job Model For Bulk Workflows

Implement multi-page copy on a server-side job model from the initial build after request IDs,
protected actions, and event tracking are in place. Do not launch bulk workflows as browser-owned
loops. Use the same pattern for future bulk restore, batch layout import, scheduled duplication,
and any workflow that should survive browser close.

Required job behavior:

- app-local `Job` and `JobStep` tables
- progress, retry, cancellation, and failure metadata
- idempotency keys for retryable steps
- Cloudflare Queues for job-step dispatch, while Postgres remains the source of truth
- `CRON_SECRET`-protected worker/internal route for local development, cron sweep, and lease
  recovery
- request ID linkage and AppEvent/audit records
- admin diagnostics for job inspection and retry

## Highest Priority Engineering Updates

### 1. Build The Monorepo Platform Foundation

Problem:

- Duplicator has many reusable patterns, but future apps should not copy app-local route wiring,
  internal cron guards, request helpers, or package internals by hand.

Update:

- Keep the strategy monorepo-first for the next 6-12 months.
- Harden shared packages before app #2 starts.
- Standardize package manifests, build outputs, exports, tests, and public API docs.
- Create an app-kit helper layer for Hono/Vite embedded apps.
- Add manifest-driven app generation through `arcane.app.config.ts`.
- Create shared BigCommerce client, content, and action API packages.
- Create a real base app template or generator for future `apps/<name>` scaffolds.
- Add typed env contracts, feature registry, billing catalog DSL, route guards, generated docs, and
  `validate:app`.
- Add shared entitlement, job, audit/event, and internal admin/repair patterns.
- Update workspace bootstrap docs so Hono + Vite + React is the default embedded app stack.

Why:

- The first app should become the platform reference implementation, not a one-off product that
  future apps have to reverse-engineer.

### 2. Create Shared App-Kit Helpers

Problem:

- Health/readiness routes, config injection, protected-route sessions, internal cron auth,
  request IDs, Platform sync routes, and JSON/error responses will repeat across apps.

Update:

- Add `@arcane/bigcommerce-app-kit` or an equivalent shared helper layer.
- Compose existing packages rather than replacing them.
- Keep product-specific behavior out of the app kit.
- Include app factory conventions, standard Hono route groups, app config injection,
  `CRON_SECRET` guards, protected session helpers, request ID middleware, and response helpers.

Why:

- Shared app wiring reduces drift and makes new apps safer to bootstrap.

### 3. Make New Apps Manifest-Driven

Problem:

- A generator alone can still drift if app name, slug, routes, billing, features, env vars,
  BigCommerce scopes, callback URLs, and docs live in disconnected files.

Update:

- Add `arcane.app.config.ts` with `defineBigCommerceApp()` for app slug, name, package name, port,
  stack, BigCommerce scopes/callbacks, billing mode, feature keys, Platform API options, and
  operations flags.
- Generate route groups, `.env.example`, feature registry, docs, entitlement keys, event names, and
  validation checks from the manifest.
- Add `pnpm validate:app <name>` so CI can fail when generated docs, env contracts, callback URLs,
  feature docs/tests, billing mappings, or route groups drift.

Why:

- A typed app manifest turns app creation from "follow a checklist" into "generate, validate, and
  fill in product-specific behavior."

### 4. Build Shared BigCommerce Action APIs

Problem:

- Every app will need BigCommerce channels, content entities, widgets, billing, lifecycle, retries,
  typed errors, and safe mutations. If each app hand-writes those calls, behavior will drift and
  support/debugging will get harder.

Update:

- Add a low-level `@arcane/bigcommerce-client` package for authenticated REST/GraphQL transport,
  request IDs, retries, rate-limit handling, and typed redacted errors.
- Add domain packages such as `@arcane/bigcommerce-content` for channels, pages, regions, widgets,
  widget templates, Page Builder links, and entity normalization.
- Add `@arcane/bigcommerce-actions` for reusable server-side business actions: fetch snapshots,
  validate destination state, dry-run mutations, create restore points, publish region changes,
  retry safe failures, and log results.
- Keep product workflows in app code. Duplicator should compose tested actions into "duplicate",
  "layout import", "restore", and "saved layout" workflows rather than calling BigCommerce directly
  throughout route handlers.

Action API groups to build:

- Channel actions: list channels, normalize channel/storefront types, resolve billable channels,
  validate channel access, and snapshot channels to Platform API.
- Content/entity actions: list pages, products, categories, brands, and blog posts; fetch entity
  snapshots; create destination pages; update page content; resolve Page Builder links; normalize
  missing or deleted entities.
- Widget/layout actions: fetch page regions and widgets, map widgets by region, reconcile
  destination regions, resolve widget templates, validate widget-template compatibility, and
  publish region changes.
- Safe mutation actions: dry-run mutation, validate before publish, create restore points before
  writes, execute writes with request IDs, log results, and retry safe failures.
- Billing actions: create checkout, reconcile return, reconcile webhook, schedule change, cancel
  subscription, recover pending checkout, and sync subscription snapshots to Platform API.
- Store lifecycle actions: install, load, uninstall, remove user, logout, repair session, and
  resync store state.

BigCommerce-side rules:

- BigCommerce access tokens stay server-only and encrypted at rest.
- Every BigCommerce mutation should be idempotent where the API and app state allow it.
- Every BigCommerce call should carry a request ID and produce redacted structured logs.
- Logs should include operation, BigCommerce API area, status code, store hash, channel ID when
  relevant, and sanitized error details.
- Never log tokens, signed payloads, checkout nonces, email addresses, or full widget payloads.
- Unknown plan/product levels fail closed.
- Unified Billing remains the subscription source of truth, while app DB remains the source of
  truth for local channel selections, quotas, and workflow state.
- Platform API sync remains best-effort and must not block install, load, billing, or product
  actions.

Why:

- Future apps should build from tested BigCommerce actions instead of rediscovering auth headers,
  retries, rate limits, error normalization, logging, gating, and mutation safety every time.

### 5. Create A Real App Generator

Problem:

- A written template still leaves future apps vulnerable to drift in route registration, env files,
  docs, Drizzle starter tables, logging, and package wiring.

Update:

- Add a `pnpm create:app <name>` script or equivalent internal generator.
- Support `pnpm create:app <name> --template embedded-bc`.
- Support `pnpm create:feature <featureKey> --app <name>`.
- Support `pnpm create:billing-plan <planKey> --app <name>`.
- Generate the Hono/Vite/React app skeleton, app docs, rebuild docs, `.env.example`, Drizzle starter
  schema, lifecycle routes, health/readiness routes, internal route guard, and app-shell wiring.
- Generate the app manifest, feature registry starter, typed env contract, billing catalog starter,
  admin repair shell, job route scaffold, and test stubs.
- Require generated apps to run before product-specific code is added.

Why:

- App #2 should start from a working platform scaffold, not from a manual checklist.

### 6. Add A Feature Registry

Problem:

- Routes, nav, plan gates, events, API dependencies, docs, diagnostics, and tests can drift when a
  feature is added manually.

Update:

- Add a shared feature registry with `defineFeature()`.
- Track feature key, route, nav label/group, required plan, channel requirement, API routes, event
  names, docs path, admin diagnostics, and required tests.
- Use the registry to generate nav, route gates, entitlement tests, route docs, support diagnostics,
  and event coverage checks.

Why:

- New app features become repeatable units instead of scattered route/UI/docs changes.

### 7. Add Typed Env Contracts

Problem:

- Env vars currently require docs, `.env.example`, runtime validation, Cloudflare Worker bindings,
  Hyperdrive/R2 setup, migration database URLs, preflight checks, and redaction lists to stay
  manually aligned.

Update:

- Add `@arcane/env` or app-kit env helpers with `defineAppEnv()`.
- Generate `.env.example`, runtime validation, docs tables, Cloudflare variable/binding
  checklists, Railway/Neon direct migration URL checklists, preflight checks, and redaction
  metadata from one contract.

Why:

- New apps should fail fast on missing configuration and should not need hand-written env docs.

### 8. Add A Billing Catalog DSL

Problem:

- Billing catalogs, entitlement matrices, pricing UI, BigCommerce product-level mappings, quote
  math, and Platform subscription snapshots are tightly related.

Update:

- Add `defineBillingCatalog()` through `@arcane/billing-catalog` or an equivalent package.
- Generate or validate entitlement matrices, checkout quote logic, pricing-card data,
  annual/monthly interval options, product-level mappings, and plan-gate tests.

Why:

- Paid apps should add plans by editing a typed catalog, not by updating unrelated billing, UI, and
  test files by hand.

### 9. Add Protected Action Route Guards

Problem:

- Every protected route repeats session resolution, store membership, entitlement checks, request
  IDs, JSON errors, event logging, and diagnostics.

Update:

- Add `protectedAction()` wrappers for Hono routes.
- Include session resolution, encrypted-token loading, feature/channel entitlement decisions,
  request ID propagation, AppEvent logging, JSON/error responses, redaction, and support-safe
  diagnostics.

Why:

- App route handlers should focus on product behavior, not reimplementing platform enforcement.

### 10. Add A Shared BigCommerce Test Kit

Problem:

- New apps need repeatable BigCommerce scenarios without relying on a live store for every basic
  workflow.

Update:

- Add `packages/bigcommerce-test-kit` and optionally `apps/bigcommerce-sandbox`.
- Fake channels, pages, entities, widgets, regions, widget templates, Page Builder links, deleted
  entities, rate limits, failed API responses, billing subscriptions, webhook payloads, and checkout
  return flows.

Why:

- Core workflows can be tested quickly and consistently before manual BigCommerce sandbox QA.

### 11. Add A Shared Entitlement Engine

Problem:

- Billing status, plan tier, feature gates, channel allowlists, free quota, and upgrade prompts are
  tightly related but can drift if each app implements them independently.

Update:

- Add `@arcane/entitlements` or an equivalent shared package.
- Provide typed decisions for "can use feature", "can access channel", "limit exceeded", and
  "required upgrade".
- Keep app-specific plan catalogs and feature matrices injectable, not hard-coded in the package.
- Use the same entitlement result shape in server route guards, UI disabled states, and billing
  upgrade prompts.
- Add action-specific decisions such as `canUseFeature`, `canAccessChannel`, `canDuplicate`, and
  `canUseBillingAction`.
- Return structured decisions with `allowed`, `reason`, `requiredPlan`, `upgradeAction`, and a
  merchant-facing `messageKey`.
- Use the same decision object for server enforcement, UI disabled states, billing prompts, logs,
  support diagnostics, and admin/repair tools.

Why:

- Shared entitlement decisions reduce security mistakes and make paid features consistent across
  apps.

### 12. Add A Shared Admin/Repair Panel Pattern

Problem:

- Every app will need support-only tools for stuck installs, billing states, outbox failures, and
  store diagnostics.

Update:

- Define a shared internal admin route pattern protected by internal auth or explicit allowlists.
- Standardize read-only diagnostics for store, user, session, plan, billing, Platform outbox, and
  recent app events.
- Standardize audited repair actions such as subscription resync, stale pending checkout cleanup,
  outbox replay, and notification retry.
- Make repair modules composable: install diagnostics, auth/session repair, billing repair,
  Platform outbox replay, BigCommerce store resync, app events viewer, notification retry, and job
  inspector.
- Keep app-specific repair actions in the app, but use common UI and audit conventions.

Why:

- Support workflows become safer when diagnostics and repairs are explicit, permissioned, and
  logged.

### 13. Add Shared Job System Primitives

Problem:

- Multi-page copy is client-looped and duplication requests are synchronous. Future apps will also
  need long-running, retryable workflows.

Update:

- Add shared conventions for app-local `Job` and `JobStep` tables.
- Add a shared worker/internal route pattern with `CRON_SECRET` protection.
- Standardize job states, progress reporting, retries, idempotency keys, and failure metadata.
- Move multi-page copy, large layout imports, bulk restore, and future scheduled workflows to jobs.

Why:

- Better recovery, progress, retries, rate-limit control, and support visibility.

### 14. Make Audit/Event Tracking First-Class

Problem:

- App events are useful today, but future apps need consistent event shape for support, product
  analytics, billing analysis, Platform API rollups, and security review.

Update:

- Standardize event fields across apps: store hash, channel ID, actor, request ID, feature,
  operation, status, plan tier, billing status, and redacted metadata.
- Define shared event naming rules and app-specific namespaces.
- Ensure support/repair actions emit audited events.
- Use the same event schema for Platform rollups where possible.

Why:

- A consistent audit trail makes cross-app operations and customer support much easier.

### 15. Move To Cookieless-Only Auth

Problem:

- Current auth is CHIPS-aware but still relies on cookies for normal API calls and HTML entry.

Update:

- Add app-issued bearer session tokens.
- Do not implement production cookie fallback.
- Required flows must pass with cookies disabled.
- Protected API requests with cookies but no bearer token must return 401.
- Update client fetchers to send `Authorization`.
- Update Hono HTML gate so valid BigCommerce launches work without cookies.
- If using URL-fragment bootstrap, make the HTML gate soft because fragments are not visible to the
  server.

Why:

- BigCommerce embedded apps need to survive third-party cookie restrictions across Chrome, Safari,
  and privacy-hardened browser settings.

### 16. Add Request IDs Across Hono Routes

Problem:

- Observability docs define request ID conventions, but Duplicator does not yet apply a complete
  Hono request-context middleware.

Update:

- Generate or read `x-request-id`.
- Add to response headers.
- Attach to logger, Sentry, AppEvent, Platform API calls, and BigCommerce calls.
- Add request ID to protected action guards and internal cron routes.

Why:

- Debugging billing and duplication failures becomes much faster when a support case can map to one
  request ID.

### 17. Generate Repetitive Docs From Contracts

Problem:

- Route inventories, env tables, feature gates, billing plans, event names, cron routes, Platform
  sync types, and repair modules drift when they are only hand-written.

Update:

- Generate repetitive reference sections from the app manifest, feature registry, env contract,
  billing catalog, and Platform sync declarations.
- Commit generated docs or check them in CI so drift is visible.

Why:

- Humans should document behavior and decisions. Contracts should generate reference tables.

### 18. Keep Docs Matched To Hono Route Layout

Problem:

- Historical docs and progress notes can still mention older route paths or removed features.

Update:

- Keep current behavior docs on `src/server/*-routes.ts`.
- Keep Compare documented as removed or future-only unless it is reintroduced in `src/client/App.tsx`.

Why:

- A rebuild doc set is only useful if current app docs do not contradict it.

## Product Features

### Saved Layout Library

Add an in-app saved layout library:

- save exports to app DB
- name layouts
- tag by template type
- clone within store
- optionally share across stores later

Why:

- Export/import is useful but file-based. A stored library would make repeated work faster and
  create a path toward paid template packs.

### Import Preview And Validation

Before publishing an import:

- show missing widget templates
- show removed/global regions
- show unmatched destination regions
- show total widgets/layouts to be published
- show whether destination will be cleared

Why:

- Reduces destructive import surprises.

### Restore Diff

Before applying a restore point:

- compare current live page to restore snapshot
- show widgets added, removed, moved, or replaced

Why:

- Restore is inherently risky. A diff makes rollback decisions safer.

### Manual Restore Points

Add a "Save restore point" action for Starter+:

- capture current page without running a duplicate
- allow names/notes
- enforce retention by plan

Why:

- Merchants may want a checkpoint before manually editing in Page Builder.

### Duplicate Preview

Add a dry-run mode:

- estimate affected regions
- count widgets
- detect duplicate widget/template UUIDs
- detect missing destination entity
- detect SEO copy availability

Why:

- Gives confidence before writes and helps support troubleshoot.

### Retry Failed Duplication

Add retry from History:

- store safe request summary in `DuplicationLog`
- never store tokens or full raw API bodies
- allow retry when source/destination still exists

Why:

- Many failures are transient BigCommerce API issues.

### Page Builder Deep-Link Enhancements

After success:

- keep current destination deep-link
- add "open source page" and "open destination page"
- store recent links in History

Why:

- Speeds merchant verification.

### Widget Template Mapping Improvements

For cross-store imports:

- suggest matches by name, schema shape, and widget type
- warn when template schema differs
- allow saving mappings per store pair

Why:

- Current mapping is necessary but could be more automated.

### Cross-Channel Copy Reconsideration

Current behavior rejects cross-channel duplication server-side.

Potential update:

- Add explicit cross-channel mode for Pro+ or Plus.
- Require destination channel confirmation.
- Re-run widget-template availability checks for destination channel.
- Keep default same-channel behavior.

Why:

- Multi-storefront merchants may expect copying from one channel to another.

## Billing And Plan Updates

### Annual Billing

Add annual prices to the catalog if BigCommerce setup supports it:

- annual base price per paid tier
- annual channel add-on price
- billing interval selector

Why:

- Higher retention and lower billing friction for committed merchants.

### Billing Timeline

Show a merchant-facing billing event timeline:

- checkout started
- checkout completed
- webhook received
- plan changed
- scheduled change created/cancelled/applied
- subscription cancelled

Why:

- Reduces support ambiguity around billing state.

### Admin Repair Panel

Add an admin-only route protected by store allowlist or internal auth:

- force subscription resync from BigCommerce
- clear stale pending checkout
- inspect Platform outbox status
- inspect current plan, selected channels, and product level

Why:

- Billing edge cases will happen. Repair tools should be explicit and audited.

### Better Pending Checkout UX

Add:

- pending checkout age
- continue checkout
- clear checkout
- explain why new changes are blocked
- billing timeline entries for checkout return, webhook reconciliation, scheduled change,
  cancellation, and repair actions

Why:

- Current route supports clearing pending checkout; UI can make the state clearer.

## Auth And Security Updates

### Bearer Auth And Token Rotation

Add:

- short-lived bearer sessions
- server-side session version or revocation table if needed
- clear token on logout
- reissue on `/api/load`

### CSP Hardening

Add strict Content Security Policy:

- `frame-ancestors` for BigCommerce origins
- script and style sources appropriate for Vite app
- no broad wildcard origins

### Origin Checks For Mutations

Current logout checks trusted app origin. Extend origin checks to other sensitive mutations where
appropriate. Bearer auth reduces CSRF exposure, but sensitive mutations should still reject
unexpected embedded origins.

### Audit Multi-User Permissions

Current `StoreUser` grants store membership. Future work could distinguish:

- app admin
- billing manager
- editor
- viewer

BigCommerce payloads may not provide enough role detail, so this needs careful validation.

## Observability Updates

### More App Events

Add events:

- `layout.exported`
- `layout.imported`
- `restore.applied`
- `editor.saved`
- `rearrange.saved`
- `multipage.started`
- `multipage.completed`
- `billing.cancelled`
- `billing.scheduled_change`

### Outbox Monitoring

Add:

- failed count metric
- oldest pending event age
- dead-letter after max attempts
- internal endpoint to inspect failed payload metadata without exposing secrets
- admin diagnostics for failed count, oldest pending age, and dead-letter count

Keep `/api/health` process-only. Use readiness, support diagnostics, or an admin endpoint for
outbox lag so Platform API delay does not make the app look down.

### Sentry Context

Add tags:

- route
- operation
- plan tier
- billing status
- BigCommerce API area
- request ID

### Log Sampling

Keep normal logs concise, but add debug-level structured logs around:

- billing checkout classification
- webhook reconciliation
- duplicate publish phases
- Platform sync delivery

## Testing Updates

### Contract Tests

Add tests that pin API request/response contracts:

- `/api/plan`
- `/api/billing/status`
- `/api/bc/duplicate`
- `/api/layouts/import`
- `/api/restore/:id/apply`

### Browser Tests

Add Playwright flows:

- no-cookie embedded launch
- duplicate page happy path with mocked BigCommerce APIs
- billing checkout resume/clear
- layout import with mapping step
- restore apply confirmation

### Billing Tests

Add fixtures for:

- active subscription
- trialing subscription
- past due
- suspended
- cancelled
- unknown product level
- webhook with no pending change
- webhook arriving before return route
- return route replay

## Documentation Updates

Add:

- one page per active route under `docs/rebuild/pages/` if this single page becomes too large
- screenshots or diagrams for each workflow
- API request/response examples
- error catalog with merchant-facing copy and support meaning
- BigCommerce setup guide with Developer Portal screenshots
- local billing-server runbook

## Product Packaging Ideas

Potential future paid features:

- saved layout library
- scheduled duplication jobs
- cross-channel duplication
- bulk restore
- page template packs
- AI-assisted widget mapping suggestions
- advanced history export
- team permissions
- staging/draft publish workflow

Potential free tier improvements:

- guided first copy
- choose free channel before first duplication
- one manual restore point
- clearer quota progress

Potential cross-sell ideas:

- Widgets companion app banner when imported layouts reference missing widget templates.
- CMS-powered promotions for stores with multiple active channels.
- Discount prompt when merchant has another Arcane app installed.
