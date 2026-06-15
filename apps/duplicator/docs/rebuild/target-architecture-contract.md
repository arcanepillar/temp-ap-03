# Target Architecture Contract

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-06-14`
- Canonical sources: `index.md`, `before-rebuild.md`, `hosting-data-platform.md`, `runtime-architecture.md`, `auth-cookieless.md`, `bigcommerce-standards-checklist.md`, `day-one-readiness.md`

## Purpose

This document is the short canonical target for the rebuild. When older docs describe current
behavior, legacy files, or historical tradeoffs, this contract wins for the new monorepo.

Codex should read this before implementation. If another rebuild doc conflicts with this file,
update the other doc or record an explicit exception.

## Non-Negotiable Target

- BigCommerce embedded apps only.
- pnpm workspaces with Turborepo.
- Cloudflare Workers runtime for embedded app APIs and Vite SPA assets.
- Hono for server routes.
- Vite React SPA for merchant UI.
- Cloudflare Hyperdrive for runtime Postgres access.
- Railway Postgres as the initial app database provider.
- Neon Postgres as the later app-by-app migration target.
- Cloudflare R2 for large artifacts.
- Drizzle schema and generated SQL migrations.
- Drizzle repository/service modules, not table queries inside route handlers.
- Cookieless-only production auth with app-issued bearer session JWTs.
- No production cookie fallback.
- BigCommerce access tokens server-side only and encrypted at rest.
- Request ID middleware before route groups.
- `protectedAction()` or equivalent shared route guard for protected writes.
- Typed API contracts before route handlers and client hooks depend on them.
- Feature registry as source of truth for nav, route gates, entitlement gates, events, docs, and tests.
- `pnpm validate:app <name>` as an architectural gate.
- BigCommerce Marketplace standards checklist with evidence before launch.
- Day-one readiness evidence before launch, covering security, observability, support operations,
  QA, accessibility, backups, disaster recovery, release management, legal/privacy, Marketplace
  assets, reviewer package, and enterprise-readiness hooks.
- Internal admin/support dashboard for merchant lookup, request ID search, install/session/billing
  diagnostics, job history, webhook/outbox/dead-letter state, AppEvent timeline, and audited
  repair actions.
- Per-app `docs/readiness/` evidence files generated from the shared readiness checklist.

## Explicitly Not Target

- No Prisma in new app code.
- No Cloudflare D1 as the operational app database for billing, jobs, audit, outbox, or restore
  state.
- No Node-only request handler dependencies in Worker routes.
- No side-effectful `build` command that applies migrations.
- No client-side BigCommerce tokens.
- No browser-owned loop for bulk workflows.
- No app-to-app relative imports.
- No untyped protected API fetches.
- No launch plan that treats legal/privacy docs, support runbooks, release process, Marketplace
  assets, or reviewer evidence as post-launch work.

## Standard Runtime Shape

```txt
BigCommerce admin iframe
  -> Cloudflare Worker
     -> Hono lifecycle/API routes
     -> Vite SPA assets
     -> Hyperdrive
        -> Railway Postgres initially
        -> Neon Postgres later
     -> R2 for large artifacts
     -> BigCommerce APIs with encrypted server-side token
     -> optional Platform API via outbox
```

## Standard Database Shape

Every tenant-owned row must be scoped by `storeHash` or a store foreign key. Repository methods
must accept a tenant scope and apply it in queries.

Required patterns:

- `TenantScope` object passed through protected actions and repositories.
- Composite uniqueness includes tenant scope where needed.
- Indexes cover `storeHash`, `requestId`, `jobId`, status, and timestamps.
- R2 object keys include app slug and store hash.
- Migrations are generated SQL files committed to git.
- Runtime access uses Hyperdrive.
- Migration/admin scripts use direct Railway or Neon Postgres URLs.

## Standard Job Shape

Use generic job routes:

```txt
POST /api/jobs
GET /api/jobs/:id
POST /api/jobs/:id/cancel
POST /api/internal/jobs/run
POST /api/admin/jobs/:id/retry
```

Product workflows identify themselves with `kind`, for example:

```txt
kind: multipage.copy
```

Do not add product-specific job creation routes unless a future workflow has a documented reason.

Initial execution backend:

- DB-backed `Job` and `JobStep` rows are the source of truth.
- Cloudflare Queues dispatch job-step execution.
- `POST /api/internal/jobs/run` remains as a `CRON_SECRET`-protected fallback and lease recovery
  path.
- Cron sweeps recover stuck leases and enqueue retryable work.

## Standard Migration Tasks

Root scripts should separate build from migration:

```txt
pnpm build       # compile only
pnpm migrate    # apply Drizzle migrations through direct DB URL
pnpm validate   # architecture/docs/standards checks
```

Production deploy order:

1. typecheck
2. lint
3. test
4. validate
5. migrate
6. deploy Worker
7. smoke test

## Standard Launch Gate

An app is not launch-ready until:

- no-cookie install/load/API/product tests pass
- `pnpm validate:app <name>` passes
- BigCommerce standards evidence is complete
- day-one readiness evidence is complete for launch-blocking categories
- Drizzle migrations apply cleanly to a restored backup
- R2 artifact ownership and retention tests pass
- admin/repair routes require internal auth
- internal admin/support dashboard supports request ID and merchant diagnostics
- rollback and incident runbooks exist
- accessibility and embedded browser QA pass
- support, legal/privacy, release, security questionnaire, and Marketplace reviewer materials are
  ready when the app is heading to Marketplace review

## Maintenance Rule

Update this file whenever the target runtime, database, auth model, job backend, deployment model,
or validation gate changes. Then update adjacent docs to remove drift.
