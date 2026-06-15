# 01. Hosting And Data Platform

## Goal

Implement the provider foundation for every app:

```txt
Cloudflare Workers
  -> Hono runtime and Vite SPA assets
  -> Cloudflare Hyperdrive
      -> Railway Postgres initially
      -> Neon Postgres later
  -> Cloudflare R2 for artifacts
```

## Why This Exists

Workers keep runtime cost low and deployment simple. Postgres keeps billing, jobs, audit, outbox,
and restore workflows durable. Hyperdrive lets Worker runtime use Postgres cleanly. R2 keeps large
snapshots and artifacts out of the database.

## Learn Before Coding

- Why D1 is not the primary database for this app.
- Why runtime DB access and migration DB access are different.
- Why large JSON/blob artifacts belong in R2 with metadata in Postgres.
- How Hyperdrive changes the way database clients are constructed.
- Why Cloudflare Queues can dispatch background work while Postgres remains the source of truth.
- Why migration commands must use direct provider URLs and stay outside the build command.

## Inputs

- `../hosting-data-platform.md`
- `../runtime-architecture.md`
- `../target-architecture-contract.md`
- `knowledge/infra/cloudflare.md`
- `knowledge/infra/railway.md`

## Files To Create

```txt
apps/duplicator/wrangler.jsonc
apps/duplicator/lib/env.ts
apps/duplicator/lib/db-runtime.ts
apps/duplicator/lib/storage.ts
apps/duplicator/docs/operations/hosting.md
```

## Implementation Steps

1. Add `wrangler.jsonc` with Worker name, asset config, Hyperdrive binding, R2 binding, optional
   Queue binding, and env vars.
2. Add typed env/provider contract.
3. Add runtime DB adapter that receives the Hyperdrive binding.
4. Add direct migration env docs for Railway Postgres.
5. Add R2 storage helper with key-prefix conventions.
6. Add provider diagnostics that show provider names without leaking secrets.
7. Document Railway-to-Neon cutover steps in app docs.
8. Add a minimal Drizzle + Hyperdrive proof route or repository smoke test before the full schema
   lands.
9. Add a `migrate` script that applies generated Drizzle SQL migrations with the direct Postgres
   URL and is never called from `build`.
10. Add Queue binding conventions for job-step dispatch, with `POST /api/internal/jobs/run` kept
    as a `CRON_SECRET`-protected fallback and lease recovery route.

## Contracts

Runtime env must include:

```txt
APP_URL
APP_SLUG
CLIENT_ID
CLIENT_SECRET
JWT_KEY
TOKEN_ENCRYPTION_KEY
DATABASE_PROVIDER
DATABASE_RUNTIME
OBJECT_STORAGE_PROVIDER
```

Worker bindings:

```txt
HYPERDRIVE
APP_ARTIFACTS_R2
JOB_QUEUE
```

Migration/admin env:

```txt
DATABASE_URL
DIRECT_DATABASE_URL
```

## Acceptance Criteria

- Worker local preview can boot.
- Runtime code does not require direct `DATABASE_URL`.
- Drizzle migrations use direct Railway Postgres URL outside Hyperdrive.
- `pnpm --filter duplicator build` does not apply migrations.
- `pnpm --filter duplicator migrate` applies Drizzle migrations through the direct Postgres URL.
- Cloudflare Queue binding is documented for job dispatch, even if the first local runner uses the
  internal route.
- R2 helper never stores secrets or tokens.
- Provider diagnostics are redacted.

## Verification

```bash
pnpm --filter duplicator typecheck
pnpm --filter duplicator build
pnpm --filter duplicator preview
```

## Codex Review Questions

- Why does runtime use Hyperdrive instead of raw `DATABASE_URL`?
- What belongs in R2 versus Postgres?
- What changes when moving from Railway Postgres to Neon?
- What provider values are safe to expose in diagnostics?
