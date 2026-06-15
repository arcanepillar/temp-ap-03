# Rebuild Checklist

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-06-13`

## Phase 0: Decisions

- [ ] Read `docs/rebuild/before-rebuild.md`.
- [ ] Read `docs/rebuild/target-architecture-contract.md`.
- [ ] Read `docs/rebuild/bigcommerce-standards-checklist.md`.
- [ ] Read `docs/rebuild/day-one-readiness.md`.
- [ ] Read `docs/rebuild/standards-evidence-schema.md`.
- [ ] Read `docs/rebuild/webhook-lifecycle.md`.
- [ ] Read `docs/rebuild/marketplace-submission-runbook.md`.
- [ ] Read `docs/rebuild/build-notes/index.md`.
- [ ] Update `docs/rebuild/before-rebuild.md` if any default runtime, database, monorepo,
      copied-docs, or first-Codex-prompt decision changes.
- [ ] Use one build note per implementation slice when working with Codex.
- [ ] Confirm monorepo-first as the default strategy for the next 6-12 months.
- [ ] Decide extraction vs contract-based rebuild only if a separate repository is required.
- [ ] Keep shared packages private workspace packages unless publishing becomes necessary.
- [ ] Make auth cookieless-only from day one.
- [ ] Treat no-cookie install/load/API/billing/product smoke tests as auth acceptance criteria.
- [ ] Do not implement production cookie fallback unless a future migration explicitly requires it.
- [ ] Use Cloudflare Workers as the default embedded app runtime.
- [ ] Use Cloudflare Hyperdrive for runtime Postgres access.
- [ ] Use Railway Postgres as the initial app database provider.
- [ ] Keep Neon Postgres as the documented later migration target for successful apps.
- [ ] Use Cloudflare R2 for restore snapshots, layout exports, large job artifacts, debug bundles,
      and generated exports.
- [ ] Do not use D1 as the primary database for apps with billing, jobs, audit, outbox, or restore
      state.
- [ ] Treat BigCommerce Marketplace standards checklist completion as a launch and Marketplace
      submission gate.
- [ ] Treat day-one readiness checklist completion as a launch and Marketplace submission gate.
- [ ] Generate `docs/standards.evidence.json` for every app and make it a validation gate.
- [ ] Generate `docs/readiness/` evidence files for every app and make launch-blocking categories
      part of `pnpm validate:app <name>`.
- [ ] Keep the app target aligned with `target-architecture-contract.md` whenever older docs or
      legacy code disagree.
- [ ] Declare required webhooks in `arcane.app.config.ts` and generate their registration,
      processing, replay, diagnostics, and standards evidence.
- [ ] Use generic `POST /api/jobs` with `kind`-based handlers for launch; do not add
      workflow-specific job creation routes.
- [ ] Keep `build` and `migrate` separate. Do not let any build script apply database migrations.
- [ ] Add accessibility and embedded-browser QA as launch criteria, not post-launch polish.
- [ ] Add legal/privacy docs, support operations, release management, security questionnaire,
      Marketplace reviewer package, and enterprise-readiness hooks as initial-build scope.
- [ ] Decide whether to keep app slug `duplicator`.
- [ ] Decide whether to keep current plan names and prices.
- [ ] Decide whether to include Platform API and notifications at launch or phase them in.
- [ ] Decide whether Compare is removed or rebuilt as an active route.

## Priority Track: Lifecycle Stabilization

- [ ] Add request ID middleware before deeper lifecycle rewrites.
- [ ] Return `x-request-id` on every Hono response.
- [ ] Attach request ID to logger context, Sentry scope, AppEvent rows, audit rows, Platform API
      calls, and BigCommerce calls.
- [ ] Add request-in/request-out structured logging with method, path, status, duration, request ID,
      operation, and store hash when known.
- [ ] Add Sentry tags for route, operation, request ID, store hash, plan tier, billing status,
      BigCommerce API area, job ID, and job step ID.
- [ ] Move auth to cookieless-only with app-issued bearer session JWTs.
- [ ] Do not require partitioned cookies for any accepted launch, API, billing, or product flow.
- [ ] Reject protected API requests that only provide cookies and no bearer token.
- [ ] If using URL-fragment bootstrap, make the HTML entry gate soft because fragments are not
      visible to Hono.
- [ ] Update all client fetch/SWR helpers to send `Authorization: Bearer <token>`.
- [ ] Add monitoring for no-cookie launch success and bearer-auth request counts.
- [ ] Add shared metrics hooks for launch success, auth failures, protected action latency,
      BigCommerce rate limits, job queue age, billing webhook delay, and outbox dead letters.
- [ ] Add an app-local `protectedAction()` wrapper before moving it into app-kit.
- [ ] Make `protectedAction()` own session resolution, StoreUser membership, token loading,
      entitlements, request IDs, AppEvent logging, JSON errors, and diagnostics.
- [ ] Add pending checkout UX for age, continue checkout, clear checkout, and blocked-change
      explanation.
- [ ] Add billing timeline entries for checkout, return, webhook, scheduled changes, cancellation,
      and repair actions.
- [ ] Add protected `/api/admin/*` diagnostics and audited repair routes.
- [ ] Add install diagnostics, session diagnostics, billing repair, outbox replay, AppEvent viewer,
      notification retry, job inspector, and store resync modules.
- [ ] Add PlatformSyncEvent max-attempt handling and dead-letter state.
- [ ] Expose outbox failed count, oldest pending age, and dead-letter count in admin diagnostics or
      a support endpoint.
- [ ] Keep `/api/health` process-only; expose dependency and outbox lag through readiness,
      diagnostics, or alerts.
- [ ] Add request ID to AppEvent as a first-class field, or validated metadata until the schema
      migration lands.
- [ ] Add actor/user ID to AppEvent or audit metadata without storing email addresses.
- [ ] Expand AppEvent coverage for layout export/import, restore apply, editor save, rearrange
      save, multipage start/complete, billing cancel, scheduled changes, and repair actions.
- [ ] Fix reinstall notification behavior so reinstalled stores receive a welcome-back lifecycle
      path rather than a duplicate first-install path.
- [ ] Define production monitoring signals before wiring the log drain.
- [ ] Implement multi-page copy on a server-side `Job`/`JobStep` model after request IDs,
      `protectedAction()`, and event tracking are in place.
- [ ] Route all BigCommerce calls through a per-store limiter with retry-after handling and write
      concurrency caps.

## Phase 1: Monorepo Foundation

- [ ] Standardize shared package manifests and build outputs.
- [ ] Ensure package exports expose public APIs only.
- [ ] Document shared package public APIs and boundaries.
- [ ] Add package-level tests for auth, embed, billing, Platform API, logging, and notifications.
- [ ] Create `@arcane/bigcommerce-app-kit` or an equivalent shared helper layer.
- [ ] Add Cloudflare Workers app factory conventions for Hono route registration and Vite SPA
      fallback.
- [ ] Add Hyperdrive runtime database binding helpers and provider diagnostics.
- [ ] Add R2 artifact storage helpers for snapshots, exports, job artifacts, debug bundles, and
      retention cleanup.
- [ ] Add standard Hono route group helpers for lifecycle, health, readiness, and internal routes.
- [ ] Add shared app config injection for Vite-served HTML.
- [ ] Add shared `CRON_SECRET` internal cron guard.
- [ ] Add shared JSON and error response conventions.
- [ ] Add typed API contract helpers for request schemas, response schemas, generated client
      fetchers, internal OpenAPI docs, and contract tests.
- [ ] Add request ID middleware and propagation conventions.
- [ ] Make cookieless-only auth shared through the auth/embed packages.
- [ ] Create a real Hono/Vite embedded app generator such as `pnpm create:app <name>`.
- [ ] Ensure the generator creates docs, env examples, Drizzle starter schema, SQL migrations,
      lifecycle routes, health/readiness, and app-shell wiring.
- [ ] Add `arcane.app.config.ts` manifest schema through `defineBigCommerceApp()`.
- [ ] Make the app generator config-driven from the app manifest.
- [ ] Add `pnpm create:feature <featureKey> --app <name>`.
- [ ] Add `pnpm create:billing-plan <planKey> --app <name>`.
- [ ] Add `pnpm validate:app <name>`.
- [ ] Add typed env contract helpers and `.env.example` generation.
- [ ] Add provider env contract helpers for Worker vars/secrets, Hyperdrive bindings, R2 bindings,
      Railway direct database URLs, and future Neon direct database URLs.
- [ ] Add feature registry conventions for routes, nav, gates, API routes, events, docs, diagnostics, and tests.
- [ ] Make feature registry validation fail on routes without gates, gates without catalog
      entitlements, events without schemas, and API routes without contracts.
- [ ] Add shared entitlement engine conventions for feature, channel, quota, and upgrade decisions.
- [ ] Add shared admin console shell conventions for store lookup, diagnostics, audited repairs,
      request ID search, pagination, redaction, confirmation flows, and internal access control.
- [ ] Add modular admin repair modules for install diagnostics, session repair, billing repair, outbox replay, store resync, event viewer, notification retry, and job inspection.
- [ ] Add shared DB-backed job system primitives for long-running workflows, leases, heartbeats,
      retries, cancellation, idempotency keys, progress, per-store concurrency, and failure
      metadata.
- [ ] Standardize audit/AppEvent fields, event naming, request ID linkage, and Platform rollup mapping.
- [ ] Create shared BigCommerce client/content/action package boundaries.
- [ ] Create BigCommerce sandbox/scenario test-kit fixtures for lifecycle callbacks, no-cookie
      launch, signed payload failures, channels, pages, widgets, regions, templates, deleted
      entities, rate limits, API failures, subscriptions, webhooks, checkout returns, and Platform
      API failures.
- [ ] Standardize BigCommerce request ID propagation, retries, rate-limit handling, typed errors, and redacted logs.
- [ ] Add shared per-store BigCommerce backpressure helpers for read retries, write retries,
      retry-after handling, write concurrency caps, worker throttling, and delayed job states.
- [ ] Standardize safe BigCommerce mutation rules: dry-run, validation, restore point, idempotency, logging, and retry.
- [ ] Add shared metrics conventions and emitters for launch, auth, API, BigCommerce, jobs,
      billing, Platform sync, and notifications.
- [ ] Add shared Railway-to-Neon Postgres migration runbook templates.
- [ ] Add shared billing catalog DSL for plans, intervals, product levels, channel add-ons, features, quote math, and pricing UI data.
- [ ] Add protected action route guards that combine auth, entitlements, request IDs, AppEvent logging, JSON errors, and diagnostics.
- [ ] Add generated docs support for routes, env vars, feature gates, billing plans, events, cron routes, Platform sync types, repair modules, and test checklists.
- [ ] Add generated standards checklist support for BigCommerce Marketplace technical requirements,
      with evidence links and not-applicable reasons.
- [ ] Add generated day-one readiness support for legal/privacy, support operations, security
      questionnaire, Marketplace reviewer package, QA matrix, release management, disaster
      recovery, and enterprise-readiness hooks.
- [ ] Make `pnpm validate:app <name>` fail when required Marketplace standards evidence or
      day-one readiness evidence is missing.
- [ ] Generate and validate `docs/standards.evidence.json` from the standards evidence schema.
- [ ] Generate `docs/readiness/` templates for QA matrix, support runbooks, legal/privacy
      inventory, security questionnaire, release plan, Marketplace package, and enterprise posture.
- [ ] Add manifest-driven webhook generation for registration, delivery contracts, replay routes,
      admin diagnostics, tests, and standards evidence.
- [ ] Add shared OAuth state helper for hashed state storage, expiry, one-time use, and replay
      tests.
- [ ] Add shared tenant-scope validation helpers for repository contracts and R2 object ownership.
- [ ] Update bootstrap docs so Hono + Vite + React is the default embedded app stack.
- [ ] Use Duplicator to prove these shared contracts before app #2 starts.

## Phase 2: Repository Setup

- [ ] Create new repo or extracted branch.
- [ ] Add pnpm configuration.
- [ ] Add TypeScript, ESLint, Vite, React, Hono, Drizzle, Drizzle Kit, Vitest.
- [ ] Add Wrangler and Cloudflare Workers build/preview/deploy configuration.
- [ ] Add package aliases for `@`.
- [ ] Add shared `@arcane/*` dependencies.
- [ ] Add `@arcane/bigcommerce-client`, `@arcane/bigcommerce-content`, and `@arcane/bigcommerce-actions` once those packages exist.
- [ ] Add `@arcane/app-config`, `@arcane/env`, `@arcane/billing-catalog`, and `@arcane/bigcommerce-test-kit` once those packages exist.
- [ ] Add `arcane.app.config.ts`.
- [ ] Add `wrangler.jsonc` with Worker, Hyperdrive, R2, and optional cron bindings.
- [ ] Add root scripts for dev, build, typecheck, lint, test, and start.
- [ ] Add root or workspace scripts for Cloudflare preview/deploy.
- [ ] Add root or workspace script for `validate:app`.
- [ ] Add root or workspace script for `migrate` that runs Drizzle migrations through the direct
      Postgres URL.
- [ ] Confirm `build` scripts compile only and do not apply migrations.
- [ ] Add `.env.example`.
- [ ] Add CI checks.
- [ ] Add `docs/bigcommerce-standards-checklist.md` or generated equivalent to the app docs.
- [ ] Add generated `docs/standards.evidence.json` and schema reference to the app docs.
- [ ] Add generated `docs/readiness/` folder with day-one readiness evidence templates.
- [ ] Add release, support, legal/privacy, security questionnaire, Marketplace reviewer, and
      enterprise posture docs before product routes are considered launch-ready.

## Phase 3: Database

- [ ] Provision Railway Postgres for the app.
- [ ] Provision Cloudflare Hyperdrive pointing at Railway Postgres.
- [ ] Keep direct Railway `DATABASE_URL`/`DIRECT_DATABASE_URL` available only for migrations,
      backups, restore, and admin scripts.
- [ ] Add Drizzle schema.
- [ ] Add `OAuthState` model for install state replay protection.
- [ ] Generate starter Drizzle schema from app template.
- [ ] Add generated SQL migrations committed to git.
- [ ] Add Drizzle runtime adapter backed by Hyperdrive.
- [ ] Add DB adapter for auth package.
- [ ] Add plan helpers.
- [ ] Add duplication log helpers.
- [ ] Add restore point helpers.
- [ ] Add billing-change helpers.
- [ ] Add AppEvent helper.
- [ ] Add AppEvent actor/user ID field if event-level actor tracking is needed.
- [ ] Add app-local AuditEvent model or strict `admin.*` AppEvent schemas for repair actions.
- [ ] Add PlatformSyncEvent outbox helper if using Platform API.
- [ ] Add PlatformSyncEvent dead-letter fields or status support.
- [ ] Add Job and JobStep models for long-running workflows.
- [ ] Add notification attempt tracking if notification retry/admin diagnostics are included.
- [ ] Add `WebhookRegistration`, `WebhookDelivery`, and `WebhookReplay` if any webhook is declared
      in the manifest.
- [ ] Add tenant isolation rules: tenant-owned tables scoped by store, repositories require
      `TenantScope`, and R2 keys include app/store prefixes.
- [ ] Add retention defaults for OAuth state, idempotency keys, restore points, R2 artifacts, jobs,
      events, audit rows, outbox rows, notification attempts, and webhook deliveries.
- [ ] Add provider metadata diagnostics for `databaseProvider`, `databaseRuntime`, and object
      storage provider without exposing connection strings.
- [ ] Document the app-specific Railway-to-Neon migration sequence before launch.

## Phase 3A: Object Storage

- [ ] Provision Cloudflare R2 bucket for app artifacts.
- [ ] Add R2 binding to `wrangler.jsonc`.
- [ ] Define R2 key prefixes for store-scoped snapshots, layout exports, imports, job artifacts,
      debug bundles, and generated reports.
- [ ] Store only R2 metadata and object keys in Postgres.
- [ ] Add artifact retention and cleanup policy.
- [ ] Ensure secrets, access tokens, bearer sessions, checkout nonces, and private signed payloads
      are never written to R2.
- [ ] Add tests for tenant-scoped R2 keys and metadata ownership checks.

## Phase 4: Server Runtime

- [ ] Create Hono app factory.
- [ ] Register native routes.
- [ ] Register BigCommerce content routes.
- [ ] Register duplication workflow routes.
- [ ] Register billing routes.
- [ ] Register internal routes.
- [ ] Register admin/repair routes behind internal auth.
- [ ] Register job routes and worker/internal routes.
- [ ] Register webhook receiver and admin webhook diagnostics/replay routes when webhooks are
      declared.
- [ ] Add request ID middleware before route registration.
- [ ] Add structured request logging middleware.
- [ ] Add static asset serving.
- [ ] Add SPA fallback.
- [ ] Add HTML entry gate.
- [ ] Ensure the HTML entry gate does not block valid no-cookie launch bootstrap.
- [ ] Add health and readiness routes.
- [ ] Keep health process-only and put dependency checks in readiness or diagnostics.
- [ ] Add Sentry init.
- [ ] Add Sentry request context and route/operation tags.
- [ ] Add graceful shutdown for logger/Sentry if implemented.

## Phase 5: Auth

- [ ] Configure `CLIENT_ID`, `CLIENT_SECRET`, `AUTH_CALLBACK`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`.
- [ ] Implement `/api/auth`.
- [ ] Generate and validate OAuth state for install callbacks, with expiry and one-time use.
- [ ] Implement `/api/load`.
- [ ] Implement `/api/logout`.
- [ ] Implement `/api/uninstall`.
- [ ] Implement `/api/removeUser`.
- [ ] Verify install upserts `User`, `Store`, `StoreUser`.
- [ ] Verify load refreshes session and materializes `Plan`.
- [ ] Verify uninstall clears token and memberships but keeps `Store`, `Plan`, `BillingChange`.
- [ ] Add bearer app session bootstrap and fetch wrapper.
- [ ] Clear client-held bearer token on logout.
- [ ] Verify all required flows pass with cookies disabled.
- [ ] Verify protected API requests with cookies but no bearer token return 401.
- [ ] Add no-cookie launch tests.
- [ ] Add OAuth state missing/expired/mismatched/replayed tests.

## Phase 6: Client Shell

- [ ] Create React root.
- [ ] Add `SessionProvider`.
- [ ] Add `AppShellProvider`.
- [ ] Add navigation helper.
- [ ] Add `FeaturesLayout`.
- [ ] Add `AppHeader`.
- [ ] Add `AppNav`.
- [ ] Add `BillingStatusBanner`.
- [ ] Add `/launch-required`.
- [ ] Generate app nav from feature registry.
- [ ] Generate feature gate metadata from feature registry.
- [ ] Add merchant-safe support surface for current request ID after failed actions.
- [ ] Add app version, support link, pending checkout state, scheduled billing state, and recent job
      progress where useful.

## Phase 7: BigCommerce Action APIs

- [ ] Wire low-level BigCommerce authenticated client.
- [ ] Add request ID propagation to every BigCommerce call.
- [ ] Add redacted typed error handling for BigCommerce responses.
- [ ] Add retry and rate-limit behavior for safe reads and explicitly retryable writes.
- [ ] Implement channel list.
- [ ] Implement billable channel resolution.
- [ ] Implement channel access validation.
- [ ] Implement channel activation.
- [ ] Implement entity list for pages, categories, products, brands, blog posts.
- [ ] Implement page snapshot.
- [ ] Implement page list.
- [ ] Implement page creation.
- [ ] Implement Page Builder deep-link resolution.
- [ ] Implement regions list.
- [ ] Implement widget templates list.
- [ ] Implement widget/template compatibility validation.
- [ ] Implement destination region reconciliation.
- [ ] Implement dry-run/safe mutation action helpers.
- [ ] Implement lifecycle actions for install, load, uninstall, remove-user, logout, session repair, and store resync.
- [ ] Implement billing actions for checkout, return, webhook, schedule-change, cancel, pending recovery, and subscription snapshot sync.
- [ ] Add channel snapshot outbox sync if using Platform API.
- [ ] Add tests for API response normalization.
- [ ] Add tests for redaction, request IDs, retry/idempotency behavior, and safe mutation guardrails.
- [ ] Add BigCommerce test-kit scenarios for success, missing entity, deleted entity, rate limit, and API failure.

## Phase 8: Core Duplication

- [ ] Compose shared BigCommerce content/action helpers into the Duplicator workflow.
- [ ] Implement global-region filtering.
- [ ] Implement widget counting.
- [ ] Implement full overwrite payload.
- [ ] Implement duplicate route.
- [ ] Implement free quota enforcement.
- [ ] Implement channel enforcement.
- [ ] Implement duplication logging.
- [ ] Implement restore point capture.
- [ ] Implement merge.
- [ ] Implement smart merge.
- [ ] Implement SEO copy.
- [ ] Implement destination page URL lookup for success links.
- [ ] Add duplicate preview or dry-run support before publish.
- [ ] Add retry metadata for failed duplication attempts.

## Phase 9: Feature Pages

- [ ] Home feature grid.
- [ ] Duplicate page.
- [ ] Widget Editor.
- [ ] Rearrange.
- [ ] Multi-Page.
- [ ] Layout export/import.
- [ ] Saved layout library.
- [ ] History.
- [ ] Restore.
- [ ] Billing.
- [ ] Admin repair panel.
- [ ] Any restored Compare page.

## Phase 10: Billing

- [ ] Add catalog.
- [ ] Add plan feature matrix.
- [ ] Add pricing and channel add-ons.
- [ ] Express the catalog through the shared billing catalog DSL.
- [ ] Generate or validate entitlement matrix from the billing catalog.
- [ ] Generate or validate pricing-card data from the billing catalog.
- [ ] Configure `BC_APPLICATION_ID`, `BC_PARTNER_ACCOUNT_UUID`, `BC_ACCOUNT_API_TOKEN`.
- [ ] Configure `BC_PLAN_ID_*` aliases.
- [ ] Add shared billing routes.
- [ ] Add BigCommerce billing client.
- [ ] Add merchant account UUID resolution.
- [ ] Add checkout route.
- [ ] Add return route.
- [ ] Add webhook route.
- [ ] Add schedule-change route.
- [ ] Add apply-scheduled-change route.
- [ ] Add cancel route.
- [ ] Add pending checkout clear route.
- [ ] Add pending checkout continue and clear UI states.
- [ ] Add pending checkout age and blocked-change explanation.
- [ ] Add billing timeline events for checkout, return, webhook, scheduled change, cancellation,
      and repair.
- [ ] Add admin subscription resync route.
- [ ] Add admin stale pending checkout cleanup route.
- [ ] Add free-channel route.
- [ ] Add subscription reconciliation.
- [ ] Add billing lifecycle notification hooks.
- [ ] Add local billing-server setup for development.
- [ ] Add annual billing catalog entries if BigCommerce product setup supports them.
- [ ] Add annual billing interval selector and quote display.
- [ ] Add product-level mapping validation for every paid plan and interval.

## Phase 11: Platform API

- [ ] Add `PLATFORM_API_URL`.
- [ ] Add `PLATFORM_API_TOKEN`.
- [ ] Add install sync.
- [ ] Add uninstall sync.
- [ ] Add subscription snapshot sync.
- [ ] Add channel snapshot sync.
- [ ] Add usage summary sync.
- [ ] Add platform sync internal route.
- [ ] Add cron for outbox flushing.
- [ ] Add failed outbox monitoring.
- [ ] Add outbox dead-letter state after max attempts.
- [ ] Add admin/support diagnostics for failed count, oldest pending age, and dead-letter count.
- [ ] Add admin replay route for failed or dead-lettered PlatformSyncEvent rows.
- [ ] Ensure Platform sync payload diagnostics expose metadata only, never secrets.

## Phase 12: Notifications

- [ ] Configure Resend domain.
- [ ] Add `RESEND_API_KEY`.
- [ ] Add `NOTIFICATIONS_FROM_EMAIL`.
- [ ] Create Brevo attributes.
- [ ] Create Brevo lists.
- [ ] Add `BREVO_API_KEY`.
- [ ] Add `BREVO_LIST_ID_ACTIVE`.
- [ ] Add `BREVO_LIST_ID_TRIALING`.
- [ ] Add `BREVO_LIST_ID_CHURNED`.
- [ ] Verify install welcome.
- [ ] Verify reinstall welcome-back behavior.
- [ ] Verify uninstall goodbye.
- [ ] Verify scheduled downgrade created notification.
- [ ] Verify downgrade completed notification.
- [ ] Verify quota reached notification or in-app notification path.
- [ ] Verify checkout abandonment notification or in-app recovery path if enabled.
- [ ] Verify billing transition emails.
- [ ] Verify trial reminders.
- [ ] Add notification attempt tracking and retry diagnostics if retries are enabled.

## Phase 13: Observability

- [ ] Add structured logger.
- [ ] Add Sentry.
- [ ] Add request IDs.
- [ ] Add request IDs before cookieless-only auth routes are exposed.
- [ ] Propagate request IDs to BigCommerce calls, Platform API calls, AppEvent rows, Sentry, and
      response headers.
- [ ] Add app events.
- [ ] Add AppEvent types for layout export/import, restore apply, editor save, rearrange save,
      multipage start/complete, billing cancel, scheduled changes, and repair actions.
- [ ] Add AppEvent types for notification sent/failed and job started/completed/failed.
- [ ] Add event metadata schemas and event version notes for every new AppEvent type.
- [ ] Register feature events through the feature registry.
- [ ] Add usage rollup route.
- [ ] Add rollup cron.
- [ ] Add standard audit fields to AppEvent writes.
- [ ] Add support/repair action audit events.
- [ ] Add health monitors.
- [ ] Add readiness check in deployment platform.
- [ ] Add billing and duplicate failure alerts.
- [ ] Define alert thresholds for duplication failure rate, billing checkout abandonment,
      PlatformSync dead letters, `/api/ready` failures, route 5xx rate, missed trial reminder cron,
      old pending outbox events, job failures, and notification failure spikes.
- [ ] Define alert thresholds for no-cookie launch failures, OAuth state rejection spikes, webhook
      dead letters, job queue age, BigCommerce rate-limit spikes, and stale pending checkouts.
- [ ] Configure a log drain or equivalent dashboard for structured request logs.

## Phase 13A: Admin, Jobs, And Support

- [ ] Add internal admin auth contract using `ADMIN_API_TOKEN`, `CRON_SECRET`, allowlists, or
      future platform-admin identity.
- [ ] Add `GET /api/admin/store/:hash` install/store diagnostic route.
- [ ] Add `GET /api/admin/store/:hash/session` session diagnostic route.
- [ ] Add `GET /api/admin/store/:hash/billing` billing diagnostic route.
- [ ] Add `POST /api/admin/store/:hash/resync-subscription`.
- [ ] Add `POST /api/admin/store/:hash/clear-pending-checkout`.
- [ ] Add `GET /api/admin/platform-sync/failed`.
- [ ] Add `POST /api/admin/platform-sync/replay`.
- [ ] Add `GET /api/admin/store/:hash/events`.
- [ ] Add `GET /api/admin/store/:hash/webhooks`, `POST /api/admin/store/:hash/webhooks/resync`,
      and `POST /api/admin/webhooks/:id/replay` when webhooks are declared.
- [ ] Add notification retry diagnostics if notification attempts are persisted.
- [ ] Add `GET /api/admin/jobs/:id`.
- [ ] Add `POST /api/admin/jobs/:id/retry`.
- [ ] Ensure every repair action emits an audit event with request ID and before/after summary.
- [ ] Ensure admin responses redact tokens, signed payloads, cookies, bearer sessions, checkout
      nonces, email addresses unless explicitly needed, and full widget payloads.
- [ ] Add `POST /api/jobs` with `kind`-based job creation.
- [ ] Add `GET /api/jobs/:id`.
- [ ] Add `POST /api/jobs/:id/cancel`.
- [ ] Add `POST /api/internal/jobs/run` protected by `CRON_SECRET`.
- [ ] Implement multi-page copy through `kind: "multipage.copy"` persisted jobs from the first
      product build.

## Phase 13B: Day-One Readiness Evidence

- [ ] Create `docs/readiness/qa-matrix.md` with environment, browser, device, iframe, no-cookie,
      accessibility, performance, and regression coverage.
- [ ] Create `docs/readiness/support-operations.md` with support contacts, SLAs, escalation,
      ticket workflow, runbooks, support dashboard usage, request ID lookup, and repair boundaries.
- [ ] Create `docs/readiness/legal-privacy-compliance.md` with Terms, Privacy Policy, data
      inventory, data classification, retention, deletion, export, subprocessors, privacy request,
      and DPA posture.
- [ ] Create `docs/readiness/security-questionnaire.md` with BigCommerce security questionnaire
      evidence for encryption, secrets, token handling, tenant isolation, access control,
      vulnerability scanning, incident response, backups, logging, privacy, and retention.
- [ ] Create `docs/readiness/release-management.md` with release owner, protected branches,
      required checks, release types, version tags, migration plan, rollback plan, hotfix process,
      smoke tests, release notes, and post-release review.
- [ ] Create `docs/readiness/marketplace-reviewer-package.md` with listing copy, screenshots,
      app icon, hero image, demo video if used, reviewer account, demo store data, walkthrough,
      billing flow notes, install/load/uninstall/reinstall steps, known limitations, support links,
      pricing match, and rejection-prevention checks.
- [ ] Create `docs/readiness/disaster-recovery.md` with RTO, RPO, backup cadence, restore drill,
      R2 metadata reconciliation, encrypted token recovery, incident roles, customer communication,
      and Railway-to-Neon cutover/rollback.
- [ ] Create `docs/readiness/enterprise-readiness.md` with supported launch posture, deferred SSO
      or advanced RBAC notes, audit export, data export/delete, DPA, subprocessors, data residency,
      security contact, and procurement answers.
- [ ] Add day-one readiness items into `docs/standards.evidence.json` with category,
      sourceChecklist, applicability, owner, reviewCadence, lastVerified, evidence, and
      not-applicable reasons.
- [ ] Ensure the internal admin/support view supports merchant lookup, request ID search,
      install/session/billing diagnostics, job history, webhook/outbox/DLQ status, AppEvent
      timeline, and audited repair actions before launch.
- [ ] Ensure Duplicator demo store contains representative pages, widgets, layouts, channels,
      restore points, and locked/unsupported states for QA and Marketplace review.
- [ ] Ensure product/order/customer sync checklist items are marked `not_applicable` unless the app
      declares those scopes.
- [ ] Ensure channel/MSF behavior is documented per feature as supported, global-store-scoped,
      channel-scoped, or not applicable.

## Phase 14: Validation

- [ ] Unit tests for billing catalog and quote math.
- [ ] Unit tests for duplication merge/smart merge.
- [ ] Unit tests for destination draft mutations.
- [ ] Unit tests for auth session resolution.
- [ ] Unit tests for entitlement decision results.
- [ ] Unit tests for BigCommerce action normalization, redacted errors, and safe mutation guards.
- [ ] Unit tests for app manifest validation.
- [ ] Unit tests for env contract validation and `.env.example` generation.
- [ ] Unit tests for billing catalog DSL and generated entitlement matrix.
- [ ] Unit tests for protected action route guards.
- [ ] Integration tests for key API routes.
- [ ] Contract tests for `/api/plan`, `/api/billing/status`, `/api/bc/duplicate`,
      `/api/layouts/import`, `/api/history`, `/api/billing/webhook`, `/api/session-info`,
      `/api/logout`, `/api/internal/platform-sync`, and admin diagnostics.
- [ ] Tests for request ID response headers, log propagation hooks, AppEvent request IDs, Sentry
      tag setup, and Platform/BigCommerce request ID forwarding.
- [ ] Tests for OAuth state expiry and replay protection.
- [ ] Tests for tenant isolation in repositories and R2 ownership checks.
- [ ] Tests for webhook registration, signature verification, duplicate delivery idempotency,
      dead-lettering, and admin replay if webhooks are declared.
- [ ] Tests for PlatformSyncEvent dead-letter behavior and admin replay.
- [ ] Tests for admin auth and repair response redaction.
- [ ] Tests for notification reinstall behavior and retry diagnostics if enabled.
- [ ] Tests for job creation, polling, worker execution, cancellation, idempotent completed steps,
      and retry of failed steps.
- [ ] Integration tests using BigCommerce test-kit fixtures.
- [ ] Billing-server sandbox tests.
- [ ] Manual BigCommerce sandbox install/load/uninstall.
- [ ] No-cookie browser smoke test.
- [ ] Accessibility and narrow-iframe browser checks for launch routes.
- [ ] Production preflight command.
- [ ] `pnpm validate:app duplicator`.
- [ ] Validate `docs/standards.evidence.json` and evidence paths.
- [ ] Validate `docs/readiness/` evidence files and day-one launch-blocking categories.
- [ ] Validate legal/privacy links, support links, Marketplace reviewer package, release plan,
      security questionnaire evidence, and DR restore evidence.
- [ ] Verify generated docs are current.
- [ ] Verify `app-lifecycle-platform.md` and generated references stay aligned with implemented
      lifecycle contracts.

## Phase 15: Launch

- [ ] Update BigCommerce Developer Portal callback URLs.
- [ ] Update billing webhook URL.
- [ ] Configure Railway env vars.
- [ ] Run migrations.
- [ ] Verify `build` did not apply migrations and the explicit migration step did.
- [ ] Run preflight.
- [ ] Run `pnpm validate:app duplicator`.
- [ ] Verify `/api/health`.
- [ ] Verify `/api/ready`.
- [ ] Install app on sandbox store.
- [ ] Complete one duplicate.
- [ ] Complete one checkout.
- [ ] Verify webhook updates plan.
- [ ] Verify Platform API receives install/subscription.
- [ ] Verify logs and Sentry events are clean.
- [ ] Verify Marketplace submission runbook is complete.
- [ ] Verify day-one readiness evidence is complete for launch-blocking categories.
- [ ] Verify support, legal/privacy, security questionnaire, Marketplace reviewer package, release
      management, DR, and enterprise posture docs are complete or explicitly not applicable.

## Phase 16: Production Readiness

- [ ] Document the initial launch sequence for request IDs, logging, Sentry, `protectedAction()`,
      cookieless auth, admin diagnostics, repair routes, PlatformSync dead-lettering, billing
      timeline, notifications, jobs, and generated validation.
- [ ] Add feature flags or env gates for bearer auth, soft HTML gate, protected actions, admin
      diagnostics, admin repairs, Platform sync, notification sends, jobs, and job-backed
      multi-page copy.
- [ ] Add an additive migration plan for AppEvent actor fields, AuditEvent, PlatformSync
      dead-letter fields, NotificationAttempt, Job, JobStep, OAuthState, webhook lifecycle tables,
      BillingTimelineEvent if needed, and session revocation/versioning if needed.
- [ ] Add incident runbooks for broken install/load, no-cookie launch failure, billing webhook
      failure, stuck pending checkout, PlatformSync dead letters, failed jobs, notification outage,
      BigCommerce rate limits, DB unavailable, and token decryption failure.
- [ ] Document DB backup cadence, restore drill expectations, Drizzle migration rollback policy,
      and which Platform API data can be rebuilt from app-local state.
- [ ] Add key rotation plans for `CLIENT_SECRET`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`,
      `BC_ACCOUNT_API_TOKEN`, `PLATFORM_API_TOKEN`, notification provider tokens, Sentry/log drain
      tokens, `CRON_SECRET`, and `ADMIN_API_TOKEN`.
- [ ] Add webhook dedupe/replay ledger or equivalent billing event tracking for verified webhook
      payload hashes, processing status, replay, and redacted diagnostics.
- [ ] Define BigCommerce rate-limit/backpressure policy for read retries, write retries, job
      concurrency, Platform sync batch size, restore point limits, and duplicate payload limits.
- [ ] Add API request/response schemas and standard error envelope with `error`, `code`,
      `requestId`, and optional field errors.
- [ ] Add permissions model notes for owner, app admin, billing manager, editor, viewer, and
      internal admin/support.
- [ ] Add browser/embed QA matrix for Chrome, Chrome incognito, Safari, Firefox, third-party
      cookies disabled, BigCommerce iframe launch, direct-open blocked state, checkout return, and
      no-cookie relaunch.
- [ ] Add performance budgets for health, readiness, load, app shell, billing status, channels,
      snapshots, duplicate publish, job polling, layout import size, and restore point size.
- [ ] Add data classification for access tokens, client secrets, bearer sessions, cookies, signed
      payloads, checkout nonces, checkout URLs, emails, store hash, user IDs, widget payloads,
      billing IDs, AppEvent metadata, and Platform sync payloads.
- [ ] Add release gates for no-cookie browser smoke, billing checkout/return/webhook, admin auth,
      repair audit events, Sentry scrubber verification, no secrets in logs, PlatformSync replay,
      job flows if enabled, clean migration status, rollback docs, runbooks, and backup restore
      drill.
- [ ] Add release gates for standards evidence, Marketplace submission evidence, webhook lifecycle,
      tenant isolation, OAuth state replay protection, accessibility, alert thresholds, and
      build/migrate separation.
- [ ] Add release gates for day-one readiness evidence, support operations, legal/privacy,
      security questionnaire, Marketplace reviewer package, release management, DR restore drill,
      and enterprise-readiness hooks.
