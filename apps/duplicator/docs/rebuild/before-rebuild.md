# Before Rebuild

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-06-14`
- Canonical sources: `index.md`, `target-architecture-contract.md`, `bigcommerce-standards-checklist.md`, `day-one-readiness.md`, `standards-evidence-schema.md`, `webhook-lifecycle.md`, `rebuild-checklist.md`, `monorepo-foundation.md`, `hosting-data-platform.md`, `runtime-architecture.md`, `build-notes/index.md`

## Purpose

This file is the preflight checklist to complete before running the first Codex command in the new
monorepo. It exists so Codex starts with the right rules, architecture, docs, and constraints
instead of inventing a generic app scaffold.

Keep this file current whenever the rebuild plan changes. If the default runtime, database layer,
hosting provider, app layout, shared package boundary, auth model, or first Codex prompt changes,
update this file in the same documentation task.

## Target Foundation

The new monorepo should start with these decisions already documented:

- BigCommerce-only embedded app platform.
- pnpm workspaces with Turborepo for lifecycle task orchestration.
- Cloudflare Workers for embedded app runtime.
- Hono API routes plus Vite React SPA assets.
- Cloudflare Hyperdrive for runtime Postgres access.
- Railway Postgres as the initial app database provider.
- Neon Postgres as the later app-by-app migration target.
- Cloudflare R2 for restore snapshots, layout exports, job artifacts, debug bundles, and generated
  exports.
- Drizzle for schema, generated SQL migrations, and runtime repositories.
- Cookieless-only auth with app-issued bearer sessions.
- No production cookie fallback.
- Shared package-first architecture for auth, billing, app shell, BigCommerce clients, jobs,
  storage, observability, and validation.
- BigCommerce Marketplace standards checklist is copied into every generated app and enforced by
  validation.
- Machine-readable `docs/standards.evidence.json` is generated for every app and validated before
  launch.
- Day-one readiness docs are generated for every app and enforced by validation: QA matrix,
  support operations, legal/privacy, security questionnaire, release management, Marketplace
  reviewer package, disaster recovery, and enterprise readiness.
- Webhooks are declared in `arcane.app.config.ts` and generated into registration, delivery,
  replay, tests, admin diagnostics, and standards evidence.
- Generic `POST /api/jobs` plus `kind`-based handlers is the job creation model. Do not start with
  product-specific job creation routes.
- `build` and `migrate` are separate lifecycle tasks. Build must never apply database migrations.

## Create The New Directory

Choose the final repo path before running Codex. Example:

```bash
mkdir -p /Users/harsimran/Sites/Node/Next/bigcommerce-apps
cd /Users/harsimran/Sites/Node/Next/bigcommerce-apps
git init
pnpm init
```

Use a clean repo. Do not ask Codex to scaffold inside the old implementation repo unless the task
is explicitly to edit old docs or extract files.

## Create The Initial Folders

Create the empty top-level layout first:

```txt
apps/
packages/
knowledge/
content/
```

Expected initial app/package targets:

```txt
apps/
  duplicator/

packages/
  app-config/
  env/
  bigcommerce-auth/
  bigcommerce-client/
  bigcommerce-content/
  bigcommerce-actions/
  bigcommerce-test-kit/
  api-contracts/
  app-validator/
  billing-catalog/
  entitlements/
  jobs/
  storage/
  db-runtime/
  bigcommerce-app-kit/
  logger/
  error-reporter/
  platform-client/
  notifications/
  ui/
```

These package folders may start as placeholders. The point is to make the intended boundaries
visible before product code is added.

## Root Files To Create Before Codex Builds

Create or copy these root files before the first implementation command:

```txt
package.json
pnpm-workspace.yaml
turbo.json
tsconfig.base.json
AGENTS.md
CLAUDE.md
.gitignore
.env.example
README.md
```

`AGENTS.md` is required before Codex starts implementation. It should include:

- workspace layout
- required reading order
- BigCommerce-only rule
- no client-side BigCommerce token rule
- cookieless auth rule
- Drizzle + Hyperdrive + Postgres rule
- Cloudflare Workers default runtime
- documentation policy
- comment rules
- root command list
- rule that shared pattern changes must update `knowledge/`

`CLAUDE.md` is optional for Codex, but useful if you also use Claude. Keep it aligned with
`AGENTS.md`.

## Root Package Files

The root `package.json` should establish Turborepo from day one:

```json
{
  "private": true,
  "packageManager": "pnpm@10.0.0",
  "scripts": {
    "dev": "turbo dev",
    "build": "turbo build",
    "migrate": "turbo migrate",
    "lint": "turbo lint",
    "typecheck": "turbo typecheck",
    "test": "turbo test",
    "validate": "turbo validate",
    "validate:app": "pnpm --filter @arcane/app-validator validate"
  },
  "devDependencies": {
    "turbo": "latest",
    "typescript": "latest"
  }
}
```

The root `pnpm-workspace.yaml` should include:

```yaml
packages:
  - "apps/*"
  - "packages/*"
```

The initial `turbo.json` should include the standard lifecycle tasks:

```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "dev": {
      "cache": false,
      "persistent": true
    },
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**", ".next/**", ".open-next/**", "build/**"]
    },
    "migrate": {
      "dependsOn": ["^build"],
      "cache": false
    },
    "lint": {
      "dependsOn": ["^build"]
    },
    "typecheck": {
      "dependsOn": ["^build"]
    },
    "test": {
      "dependsOn": ["^build"],
      "outputs": ["coverage/**"]
    },
    "validate": {
      "dependsOn": ["^build", "typecheck", "lint", "test"],
      "outputs": []
    }
  }
}
```

## Knowledge Files To Copy

Copy only durable knowledge needed for the rebuild. Do not copy transient notes, logs, transcripts,
or stale progress files.

Required:

```txt
knowledge/architecture.md
knowledge/working-rules.md
knowledge/bootstrap/new-bigcommerce-app.md
knowledge/bigcommerce/auth-session.md
knowledge/bigcommerce/embed-security.md
knowledge/bigcommerce/env-and-secrets.md
knowledge/bigcommerce/billing-webhooks.md
knowledge/bigcommerce/unified-billing-api.md
knowledge/bigcommerce/widgets-api.md
knowledge/bigcommerce/content-api-patterns.md
knowledge/platform/testing-strategy.md
knowledge/infra/cloudflare.md
knowledge/infra/railway.md
knowledge/infra/caching.md
knowledge/future-apps.md
```

Recommended when available:

```txt
knowledge/apps/duplicator.md
knowledge/packages/
knowledge/decisions/
```

Copy `knowledge/platform/nextjs-patterns.md` only if the new repo includes the marketing website
or another Next.js app. Embedded apps should default to Hono + Vite + React on Cloudflare Workers,
not Next.js.

## Duplicator Docs To Copy

Copy the full rebuild docs:

```txt
apps/duplicator/docs/rebuild/
```

Confirm these files exist before the first Codex implementation command:

```txt
apps/duplicator/docs/rebuild/target-architecture-contract.md
apps/duplicator/docs/rebuild/bigcommerce-standards-checklist.md
apps/duplicator/docs/rebuild/day-one-readiness.md
apps/duplicator/docs/rebuild/standards-evidence-schema.md
apps/duplicator/docs/rebuild/webhook-lifecycle.md
apps/duplicator/docs/rebuild/marketplace-submission-runbook.md
apps/duplicator/docs/rebuild/build-notes/
```

Also copy product docs that describe current behavior and support the rebuild:

```txt
apps/duplicator/docs/index.md
apps/duplicator/docs/overview.md
apps/duplicator/docs/features.md
apps/duplicator/docs/workflows.md
apps/duplicator/docs/security.md
apps/duplicator/docs/api-surface.md
apps/duplicator/docs/live-billing-sandbox-checklist.md
apps/duplicator/docs/deep-dive/
```

Do not copy old generated output, local build output, logs, or dependency folders.

Do not copy implementation files blindly. Use old implementation files as reference only after the
new repo foundation, shared package boundaries, and contracts are in place.

## Existing App Files To Treat As Reference

When implementation starts, Codex can inspect these old app areas for behavior:

```txt
apps/duplicator/src/client/**
apps/duplicator/src/server/**
apps/duplicator/lib/**
apps/duplicator/hooks/**
apps/duplicator/context/**
apps/duplicator/package.json
apps/duplicator/vite.config.ts
apps/duplicator/tsconfig*.json
```

Reference does not mean copy. Translate behavior into the new architecture:

- Drizzle schema and repositories instead of any old ORM/client assumptions.
- Cloudflare Workers entrypoint instead of Node-only server assumptions.
- cookieless bearer session auth instead of cookie fallback.
- shared package contracts instead of app-local duplication.
- typed API contracts before client hooks.

## Environment Template

Create `.env.example` before implementation so secrets and bindings are visible:

```env
APP_URL=
APP_SLUG=duplicator
CLIENT_ID=
CLIENT_SECRET=
JWT_KEY=
TOKEN_ENCRYPTION_KEY=

DATABASE_URL=
DIRECT_DATABASE_URL=
DATABASE_PROVIDER=railway
DATABASE_RUNTIME=hyperdrive

CLOUDFLARE_ACCOUNT_ID=
CLOUDFLARE_API_TOKEN=
HYPERDRIVE_ID=
R2_BUCKET_NAME=
OBJECT_STORAGE_PROVIDER=r2

PLATFORM_API_URL=
PLATFORM_API_TOKEN=
CRON_SECRET=
ADMIN_API_TOKEN=
SENTRY_DSN=
```

Runtime Workers should not rely on `DATABASE_URL`. Runtime database access should come from the
Hyperdrive binding. `DATABASE_URL` and `DIRECT_DATABASE_URL` are for migrations, backup/restore,
and admin scripts.

## First Commit

Make an initial docs/foundation commit before asking Codex to implement code:

```bash
git add .
git commit -m "Initialize monorepo rebuild foundation"
```

The first commit should contain the root rules, copied knowledge, rebuild docs, and empty repo
shape. This gives you a clean rollback point if the first scaffold attempt goes in the wrong
direction.

## First Codex Command

Run a planning-only command first:

```txt
Read AGENTS.md, knowledge/architecture.md, knowledge/working-rules.md,
knowledge/bootstrap/new-bigcommerce-app.md, and apps/duplicator/docs/rebuild/before-rebuild.md.

Then read apps/duplicator/docs/rebuild/index.md,
apps/duplicator/docs/rebuild/target-architecture-contract.md,
apps/duplicator/docs/rebuild/bigcommerce-standards-checklist.md,
apps/duplicator/docs/rebuild/day-one-readiness.md,
apps/duplicator/docs/rebuild/standards-evidence-schema.md,
apps/duplicator/docs/rebuild/webhook-lifecycle.md,
apps/duplicator/docs/rebuild/marketplace-submission-runbook.md, and
apps/duplicator/docs/rebuild/build-notes/index.md.

We are using pnpm workspaces with Turborepo.
We are using Drizzle, generated SQL migrations, Cloudflare Workers, Hyperdrive, Railway Postgres
initially, later Neon Postgres, and R2.

Do not write code yet.

Audit the rebuild plan and propose the initial Turborepo scaffold: apps, packages, root scripts,
turbo tasks, explicit build/migrate separation, config files, package naming, validation rules,
standards evidence generation, day-one readiness templates, webhook manifest handling, copied
knowledge/docs, and the exact files you would create first.
```

Do not ask Codex to build the full app in the first command. The first command should confirm the
scaffold and file boundaries.

## First Codex Implementation Command

After reviewing the planning response, run:

```txt
Use apps/duplicator/docs/rebuild/before-rebuild.md and
apps/duplicator/docs/rebuild/build-notes/00-decisions-and-repo-foundation.md as the implementation
brief.

Set up the root pnpm + Turborepo monorepo foundation only.

Before editing, list the files you expect to touch and why.
Implement only this phase.
After editing, run pnpm install if needed, then run pnpm typecheck and pnpm build if available.
Explain the repo structure, turbo task graph, copied docs, and why each app/package exists.
```

## What Not To Do Before The First Command

- Do not install app-specific dependencies before package boundaries are decided.
- Do not copy old implementation files wholesale.
- Do not create database tables manually in Railway.
- Do not create a Cloudflare Worker before the app slug, callback URLs, and env contract are agreed.
- Do not ask Codex to build product pages before auth, database, contracts, and route guards exist.
- Do not add cookie fallback unless a future migration explicitly requires it.
- Do not use D1 as the primary operational database.
- Do not start with Prisma; use Drizzle.

## Maintenance Rule

This file must be updated whenever any of these change:

- runtime host
- database provider or database layer
- migration strategy
- object storage provider
- monorepo tool
- shared package list
- app validation or standards evidence schema
- day-one readiness evidence templates
- webhook lifecycle model
- job creation API shape
- app directory layout
- required knowledge files
- root `AGENTS.md` rules
- first Codex planning or implementation prompt
- production auth model
- Railway-to-Neon migration path

When changing the rebuild plan, include `before-rebuild.md` in the review checklist. If it becomes
stale, the first Codex command in the new repo will inherit stale architecture.
