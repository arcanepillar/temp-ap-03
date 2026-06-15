# Duplicator Rebuild Documentation

- Scope: `app-specific`
- Status: `active`
- Last reviewed: `2026-06-13`
- Canonical sources: `src/client/**`, `src/server/**`, `lib/**`, `hooks/**`, `context/**`, `src/db/schema.ts`, `drizzle/**`, `packages/*`

## Purpose

This section explains how to build the Duplicator app as a production app and the first reference
app in a reusable BigCommerce app monorepo. It also explains how to move the app into another
repository later without manual copy-paste.

It treats the current app as a set of product contracts, shared package contracts, database
contracts, and request flows that the new app can reimplement deliberately with stronger initial
platform defaults.

The goal is not to clone files blindly. The goal is to preserve the product behavior, security
boundaries, billing semantics, and BigCommerce-specific constraints while making the shared
foundation strong enough for app #2, app #3, and any future split-ready repository layout.

## Recommended Reading Order

1. [before-rebuild.md](./before-rebuild.md): preflight steps before the first Codex command in the new monorepo
2. [target-architecture-contract.md](./target-architecture-contract.md): canonical target architecture that wins when older docs drift
3. [bigcommerce-standards-checklist.md](./bigcommerce-standards-checklist.md): Marketplace technical standards every app must satisfy
4. [day-one-readiness.md](./day-one-readiness.md): full launch-readiness gate covering technical, legal, support, QA, release, Marketplace, and enterprise evidence
5. [standards-evidence-schema.md](./standards-evidence-schema.md): machine-readable evidence file for `pnpm validate:app <name>`
6. [webhook-lifecycle.md](./webhook-lifecycle.md): webhook registration, delivery, dedupe, replay, and diagnostics
7. [marketplace-submission-runbook.md](./marketplace-submission-runbook.md): launch/submission evidence and blocker review
8. [repo-extraction.md](./repo-extraction.md): how to split or recreate the app without copy-paste
9. [runtime-architecture.md](./runtime-architecture.md): current Hono, Vite, React, Drizzle, and package architecture
10. [monorepo-foundation.md](./monorepo-foundation.md): monorepo-first strategy, shared package boundaries, app-kit concept, and app template guidance
11. [plug-and-play-app-platform.md](./plug-and-play-app-platform.md): app manifest, generator, feature registry, env contracts, billing DSL, route guards, validation, and generated docs
12. [auth-cookieless.md](./auth-cookieless.md): current auth model and the changes needed for a truly cookieless BigCommerce app
13. [hosting-data-platform.md](./hosting-data-platform.md): Cloudflare Workers, Hyperdrive, Railway Postgres, later Neon Postgres, and R2
14. [app-lifecycle-platform.md](./app-lifecycle-platform.md): request IDs, logging, admin repair, audit, events, notifications, jobs, tests, security, and validation
15. [production-readiness-and-rollout.md](./production-readiness-and-rollout.md): rollout, feature flags, migrations, runbooks, backups, key rotation, webhook replay, rate limits, browser QA, privacy, and launch gates
16. [pages-and-features.md](./pages-and-features.md): every page, feature, route, data dependency, and rebuild sequence
17. [billing-plans-gating.md](./billing-plans-gating.md): Unified Billing, plans, channel add-ons, and entitlement enforcement
18. [platform-notifications-observability.md](./platform-notifications-observability.md): Platform API, logging, Sentry, email, CRM, app events, rollups, and health checks
19. [recommendations.md](./recommendations.md): suggested product, engineering, billing, auth, and operational improvements
20. [rebuild-checklist.md](./rebuild-checklist.md): step-by-step execution checklist for a new repository
21. [build-notes/](./build-notes/index.md): phase-by-phase implementation notes for building with Codex while learning the system

## Rebuild Principle

Rebuild from contracts in this order:

1. Platform contracts: auth, token storage, embed security, database schema, shared package APIs
2. Product contracts: route map, feature tier gates, duplication behavior, restore behavior
3. Billing contracts: catalog, plan rows, billing-change state machine, webhook reconciliation
4. Operational contracts: logs, app events, outbox delivery, health checks, notification side effects
5. UI contracts: shell state, route components, SWR hooks, feature-specific draft state

Do not start from React components. The React code is downstream of auth, content APIs, billing,
and channel entitlement rules. Starting with UI first tends to hide missing server-side enforcement
until late in the rebuild.

## Build Notes

Use [build-notes/index.md](./build-notes/index.md) as the hands-on implementation curriculum. Each
note explains what to build, why it exists, what APIs/data models are involved, what tests prove it,
and what questions to ask Codex after the slice is complete.

## Initial Build Baseline

Because this is a new app, do not carry forward legacy compatibility unless a future migration
requires it. The initial production build should include these platform choices from day one:

1. Cookieless-only embedded auth with app-issued bearer sessions.
2. No production cookie fallback for launch, API, billing, or product flows.
3. Cloudflare Workers runtime for Hono API routes and Vite SPA assets.
4. Cloudflare Hyperdrive for runtime Postgres access.
5. Railway Postgres as the initial managed database provider, with an app-by-app Neon migration
   path when traffic, recovery, or isolation needs justify it.
6. Cloudflare R2 for restore snapshots, layout exports, large job artifacts, debug bundles, and
   generated exports.
7. Request ID middleware before any route groups are registered.
8. Structured request/response logs, Sentry request context, AppEvent request IDs, and BigCommerce
   request ID propagation.
9. App-local `protectedAction()` before protected product routes are added.
10. Server-owned `Job` and `JobStep` workflows for bulk operations such as multi-page copy.
11. Admin diagnostics and audited repair routes before launch, with internal auth and redaction.
12. Billing lifecycle visibility, including pending checkout recovery and timeline events.
13. Feature/entitlement registry as the source for nav, UI gates, route gates, plan gates, events,
   diagnostics, and tests.
14. Typed API contracts for server validation, generated client fetchers, internal route docs, and
    contract tests.
15. Per-store BigCommerce backpressure for retries, write concurrency, job throttling, and visible
    delayed states.
16. Shared metrics for launch, auth, API, BigCommerce, jobs, billing, Platform sync, and
    notifications.
17. Scenario test kit coverage for no-cookie launch, lifecycle callbacks, BigCommerce failures,
    billing webhooks, and Platform API delay.
18. Production readiness gates for no-cookie browser smoke tests, billing checkout/return/webhook,
    dead-letter replay, backup restore drill, secrets scrubbers, and rollback docs.
19. BigCommerce Marketplace standards checklist completion, with evidence enforced by
    `pnpm validate:app <name>`.
20. Machine-readable `apps/<name>/docs/standards.evidence.json` generated from the checklist and
    validated in CI.
21. Webhook lifecycle support from the manifest: registration, delivery ledger, idempotency,
    dead-lettering, admin replay, and standards evidence.
22. Generic `POST /api/jobs` creation with `kind`-based handlers, Cloudflare Queues dispatch, and
    DB/cron lease recovery. Do not add workflow-specific job creation routes for launch.
23. Explicit OAuth state storage/validation, one-time use, short expiry, and replay tests.
24. Tenant isolation by construction: every tenant-owned repository receives `TenantScope`, every
    R2 key includes app/store ownership, and validation rejects bare tenant-owned lookups.
25. Accessibility and embedded-browser QA as implementation requirements, not post-launch polish.
26. Separate `build` and `migrate` lifecycle tasks. `build` compiles only; Drizzle migrations run
    through the direct Postgres URL in an explicit migration step.
27. SLOs, alert thresholds, data retention defaults, and Marketplace submission evidence before
    production launch.
28. Update legacy app-local agent docs during the rebuild so they no longer point future Codex
    sessions at Prisma, Node-only runtime assumptions, cookie sessions, or side-effectful builds.
29. Day-one readiness evidence for every launch-blocking category: architecture, tenant isolation,
    auth, API, billing, webhooks, jobs, security, observability, QA, accessibility, DR, release,
    legal/privacy, support operations, Marketplace assets, and enterprise hooks.
30. Internal admin/support dashboard before launch with merchant lookup, request ID search,
    install/session/billing status, job history, webhook/outbox/DLQ status, AppEvent timeline, and
    audited repair actions.
31. Legal, privacy, support, security questionnaire, Marketplace reviewer package, and release
    management docs before Marketplace submission. These are part of the initial build, not a v2
    backlog.
32. Per-app `docs/readiness/` evidence files generated from the master readiness checklist and
    validated by `pnpm validate:app <name>`.

## Platform Foundation First

Before building the next BigCommerce app, harden Duplicator as the reference implementation and
move stable cross-app behavior into shared packages or an app-kit helper layer. App #2 should not
copy Duplicator's route wiring by hand; it should consume shared auth, embed, billing, Platform
API, logging, notification, UI, request ID, cron guard, and app-shell contracts.

New apps should be generated from `arcane.app.config.ts` plus shared contracts. The generator,
feature registry, typed env contract, billing catalog DSL, BigCommerce action APIs, route guards,
admin repair modules, and `pnpm validate:app <name>` should make drift visible before product code
is added.

The shared lifecycle platform should be treated as part of that foundation, not as optional polish.
Request IDs, structured logs, typed API contracts, route guards, admin diagnostics,
AppEvent/audit conventions, outbox dead-lettering, DB-backed job primitives, per-store
BigCommerce backpressure, metrics, scenario tests, notification lifecycle hooks, contract tests,
and generated docs should be proven in Duplicator before app #2 depends on them.

Production readiness should also be planned up front. Cookieless launch, rollout flags, migration
sequencing, runbooks, backup/restore, key rotation, webhook replay, rate limits, browser QA, privacy
classification, and release gates should be explicit before the first production launch.

## Current Implementation Snapshot

- Runtime: Hono on Node.js serves API routes and static Vite output.
- Frontend: React SPA with a small custom history router in `lib/navigation.tsx`.
- Database: app-local PostgreSQL with Drizzle schema, generated SQL migrations, and repository
  modules.
- BigCommerce auth: shared `@arcane/bigcommerce-auth` package plus Duplicator-specific Drizzle
  adapter.
- Embed security: shared `@arcane/embed/core` helpers for cookie attributes and HTML entry gating.
- Billing: shared `@arcane/billing`, `@arcane/bigcommerce-billing`, and `@arcane/billing-routes`, with Duplicator injecting its catalog and persistence functions.
- Platform API: optional best-effort app-local outbox through `@arcane/platform-client`.
- Notifications: optional Resend and Brevo clients through `@arcane/notifications`.
- Observability: structured logs via `@arcane/logger`, errors via `@arcane/error-reporter/node`, usage events in `AppEvent`.

## Source Of Truth

Code remains the final source of truth. These docs are intended to make the rebuild deliberate and
auditable, but they should be checked against the implementation when behavior changes.

Use these files first when validating a rebuild:

| Concern | Primary source |
| --- | --- |
| Route registration | `src/server/app.ts` |
| Auth lifecycle | `src/server/native-api-routes.ts`, `lib/auth.ts`, `lib/db.ts` |
| Page routes | `src/client/App.tsx` |
| Shell state | `context/session.tsx`, `context/app-shell.tsx`, `@arcane/app-shell` |
| BigCommerce content API | `src/server/bigcommerce-content-routes.ts`, `lib/services/bigcommerce-content.ts` |
| Duplication workflow | `src/server/duplicator-workflow-routes.ts`, `lib/services/duplication.ts` |
| Draft editor workflow | `lib/services/destination-draft.ts`, page-duplicator components |
| Billing catalog | `lib/billing/catalog.ts` |
| Billing routes | `src/server/billing-routes.ts`, `@arcane/billing-routes` |
| Billing reconciliation | `lib/services/billing/reconcile.ts` |
| Plan and channel gates | `lib/services/plan-enforcer.ts`, `lib/services/channel-access.ts` |
| Platform sync | `lib/platform.ts`, `lib/platform-sync.ts` |
| Notifications | `lib/services/billing/notifications.ts`, `@arcane/notifications` |
| Usage events | `lib/events.ts`, `src/server/internal-routes.ts` |

## Known Documentation Drift To Keep Auditing

Some historical docs and progress notes intentionally mention removed features or older route
layouts. Keep future edits explicit about whether they describe current behavior or historical
context.

During future documentation work, audit:

- historical Compare mentions in `removed-features.md`, `progress/current-task.md`, and older tradeoff notes
- any newly added `src/server/routes/**` references, since current route files live directly under `src/server/*-routes.ts`
