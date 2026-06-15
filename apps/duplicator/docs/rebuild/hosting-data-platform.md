# Hosting And Data Platform

- Scope: `workspace-shared`
- Status: `proposed`
- Last reviewed: `2026-06-14`
- Canonical sources: `runtime-architecture.md`, `monorepo-foundation.md`, `production-readiness-and-rollout.md`, `rebuild-checklist.md`

## Purpose

This document defines the default hosting and data platform for the new BigCommerce app family.
The goal is a low-cost starting point that still preserves a clean migration path as apps grow.

Default path for embedded BigCommerce apps:

```txt
Cloudflare Workers
  -> Hono app runtime and Vite SPA assets
  -> Cloudflare Hyperdrive
      -> Railway Postgres initially
      -> Neon Postgres later when an app needs stronger isolation, scaling, or recovery controls
  -> Cloudflare R2
      -> restore snapshots, layout exports, large job artifacts, debug bundles, generated exports
  -> Cloudflare Queues
      -> job-step dispatch while Postgres remains the source of truth
```

Do not use Cloudflare D1 as the primary database for apps with billing state, jobs, audit logs,
restore points, outbox delivery, or support repair tooling. D1 can still be considered for
lightweight edge-only data in separate website or utility surfaces, but the shared embedded app
foundation should target Postgres.

## Initial Provider Choice

Use **Railway Postgres** at the beginning.

Why:

- It is cheap and fast to provision.
- It keeps the app on real Postgres from day one.
- It works with Drizzle SQL migrations and standard Postgres tooling.
- It supports the same logical schema that can later move to Neon.
- It is good enough while app traffic and revenue are still being proven.

Use one Railway Postgres database per production app when practical. If early cost pressure is high,
multiple small apps can share one Railway Postgres cluster with separate databases, schemas, and
users, but the desired long-term state is app-level database isolation.

## Later Provider Choice

Move individual successful apps to **Neon Postgres** when they need:

- stronger production isolation
- branch-based preview/staging workflows
- better serverless connection pooling posture
- longer point-in-time restore windows
- read replicas
- higher traffic headroom
- compliance or private-network features

Migration should be app-by-app. Do not migrate the whole app portfolio just because one app outgrows
Railway.

## Cloudflare Workers Runtime

New embedded apps should target Cloudflare Workers for the Hono runtime.

Runtime requirements:

- Hono must use Worker-compatible APIs.
- Route handlers must avoid Node-only modules unless they are isolated to migration/admin scripts
  that do not run in Workers.
- Server-side BigCommerce access tokens remain encrypted in Postgres and are never sent to the
  browser.
- The Vite SPA is served by the Worker with immutable static asset caching.
- Cookieless bearer auth remains the only production app auth path.
- Background work should use Worker-compatible routes, Cloudflare Queues/Workflows where useful, or
  cron-triggered internal endpoints guarded by `CRON_SECRET`.
- Queue delivery is dispatch only. Job state, leases, retries, and completion remain in Postgres so
  jobs can be recovered after queue or Worker interruptions.

## Hyperdrive

Cloudflare Hyperdrive is the runtime database connection layer.

Use:

- `HYPERDRIVE` binding for runtime app queries from Workers.
- direct `DATABASE_URL` only for migrations, local scripts, backups, and admin tooling.
- pooled/runtime-safe database client configuration.

Do not run Drizzle migrations through Hyperdrive. Migrations should run from CI, a local machine,
or a controlled migration job using the direct Railway or Neon connection string.

Build and migration commands must be separate:

```txt
pnpm build     # compile only
pnpm migrate   # apply Drizzle migrations with direct DATABASE_URL
```

Do not let a Worker build or package build apply migrations as a side effect.

## Drizzle And Worker Compatibility

Use Drizzle as the app database layer.

Drizzle is the default because it keeps the runtime light for Cloudflare Workers, keeps SQL
explicit for jobs, outbox, audit, and billing workflows, and avoids generated-client runtime
coupling.

Required split:

- `src/db/schema.ts` or `packages/db/schema/<app>.ts`: source of truth for app tables.
- generated SQL migrations committed to git.
- direct Postgres connection: migration and admin tooling.
- Hyperdrive-backed runtime connection: Worker request handling.
- repository/service modules hide Drizzle query details from route handlers.

Do not let ORM choice force the app back to a Node server. If a Drizzle helper or driver does not
work in Workers, replace that helper or driver while preserving the repository contracts.

## R2 Storage

Use Cloudflare R2 for large or append-heavy artifacts that do not need relational querying.

Store in R2:

- restore snapshots above the inline Postgres payload threshold
- layout export files
- import files
- job artifacts
- debug/support bundles
- generated reports
- long-lived app assets where appropriate

Store in Postgres:

- ownership metadata
- store hash and app slug
- R2 object key
- content type
- size
- checksum when useful
- created/updated timestamps
- retention/deletion status

Do not store BigCommerce access tokens, session tokens, checkout nonces, or private secrets in R2.

## Environment Contract

Every embedded app should use the same provider-shaped env contract.

Runtime env:

```txt
APP_URL
APP_SLUG
CLIENT_ID
CLIENT_SECRET
JWT_KEY
TOKEN_ENCRYPTION_KEY
HYPERDRIVE binding
R2 bucket binding
Cloudflare Queue binding when jobs are enabled
R2_PUBLIC_URL if public objects are served
PLATFORM_API_URL
PLATFORM_API_TOKEN
CRON_SECRET
ADMIN_API_TOKEN
SENTRY_DSN
```

Migration/admin env:

```txt
DATABASE_URL
DIRECT_DATABASE_URL if the provider exposes a separate direct URL
```

Provider metadata env:

```txt
DATABASE_PROVIDER=railway|neon
DATABASE_RUNTIME=hyperdrive
OBJECT_STORAGE_PROVIDER=r2
```

The app must not assume that `DATABASE_URL` is available in the Worker runtime. Runtime database
access should be injected through the Hyperdrive binding.

## Migration Path From Railway To Neon

Design for portability from the first migration.

Requirements:

- Use standard Postgres features unless a provider-specific feature is approved.
- Keep app schema isolated from other apps.
- Keep large blobs in R2 so database migration remains manageable.
- Use additive Drizzle SQL migrations.
- Keep direct migration scripts provider-neutral.
- Keep backup/restore runbooks written in terms of Postgres tools, not Railway-only operations.

Move an app to Neon with this sequence:

1. Freeze destructive migrations for the app.
2. Confirm Railway backup and restore procedure.
3. Provision Neon project and database.
4. Restore a Railway backup into Neon in staging.
5. Run Drizzle migration checks/status against Neon.
6. Run app contract tests and no-cookie browser smoke tests against Neon.
7. Create a new Hyperdrive configuration pointing to Neon.
8. Deploy staging Worker using the Neon Hyperdrive binding.
9. Schedule production cutover.
10. Pause writes or enter maintenance mode for the app if needed.
11. Export final Railway data and import into Neon.
12. Switch production Worker Hyperdrive binding to Neon.
13. Verify `/api/ready`, install/load, billing status, jobs, admin diagnostics, and Platform sync.
14. Keep Railway read-only until rollback window expires.

## Acceptance Criteria

The hosting/data platform is ready when:

- the Worker serves the SPA and all API routes
- no production protected route requires cookies
- runtime DB access goes through Hyperdrive
- Drizzle migrations run through a direct Postgres connection outside Hyperdrive
- build and migrate commands are separate
- R2 stores large snapshots/artifacts with Postgres metadata
- Cloudflare Queues are configured for job dispatch when jobs are enabled, with DB/cron recovery
- `/api/health` is process-only and `/api/ready` checks DB reachability
- provider metadata appears in diagnostics without leaking secrets
- Railway-to-Neon migration steps are documented before launch
- `pnpm validate:app <name>` checks provider env, bindings, R2 usage, and migration settings
