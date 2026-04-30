# Arcane & Pillar — Monorepo

## What This Is

Arcane & Pillar builds BigCommerce-only embedded apps, a marketing website, and a headless CMS.
All code lives in this pnpm monorepo. Everything targets BigCommerce merchants.

## Workspace Layout

```
arcane-and-pillar/
  apps/
    cms/              Payload CMS (Railway) — content source for website and apps
    website/          Next.js marketing site (Cloudflare Pages)
    duplicator/       BigCommerce embedded app — page/widget duplication (Railway)
    widgets/          BigCommerce embedded app — widget template library (Railway)
    billing-server/   Local test server mimicking BigCommerce Unified Billing
  packages/
    content-client/   @arcane/content-client — typed SDK for CMS REST API
    ui/               @arcane/ui — shared React components
  knowledge/          Shared cross-app reasoning, platform patterns, architecture
  content/            Public-facing product content (changelogs, docs, guides)
```

## Reading Order For Any Task

1. **This file** — understand the repo shape and which app you are in
2. `knowledge/architecture.md` — full platform architecture (read before any structural decision)
3. `knowledge/working-rules.md` — non-negotiable rules
4. The **target app's** `CLAUDE.md` — app-specific commands, constraints, and docs
5. **Task-filtered knowledge** — read only the files relevant to your current task (table below)

Do not read all knowledge files by default. Load what the task needs.

## Task-Based Knowledge Map

| Task domain                  | Read                                                                 |
| ---------------------------- | -------------------------------------------------------------------- |
| Install / auth / session     | `knowledge/bigcommerce/auth-session.md`                             |
| Embed security / iframe      | `knowledge/bigcommerce/embed-security.md`                           |
| Env vars / secrets           | `knowledge/bigcommerce/env-and-secrets.md`                          |
| Billing / webhooks           | `knowledge/bigcommerce/billing-webhooks.md`                         |
| BigCommerce billing API      | `knowledge/bigcommerce/unified-billing-api.md`                      |
| Widget templates             | `knowledge/bigcommerce/widgets-api.md`                              |
| BC content / pages API       | `knowledge/bigcommerce/content-api-patterns.md`                     |
| Next.js App Router           | `knowledge/platform/nextjs-patterns.md`                             |
| Prisma / database            | `knowledge/platform/prisma-patterns.md`                             |
| Testing                      | `knowledge/platform/testing-strategy.md`                            |
| Railway deploy               | `knowledge/infra/railway.md`                                        |
| Cloudflare deploy            | `knowledge/infra/cloudflare.md`                                     |
| Caching                      | `knowledge/infra/caching.md`                                     |
| New app bootstrap            | `knowledge/bootstrap/new-bigcommerce-app.md`                        |
| Cross-app context            | `knowledge/apps/` — per-app summaries                               |
| Package reference            | `knowledge/packages/` — package API summaries                       |

## Root Commands

```bash
pnpm dev:website          # website dev server
pnpm dev:cms              # CMS dev server
pnpm build                # build all apps
pnpm lint                 # lint all apps
pnpm typecheck            # typecheck all apps
```

Run app-specific commands from inside the app directory. Each app has its own commands in its `CLAUDE.md`.

## Core Rules

- BigCommerce only — no Shopify, no generic e-commerce patterns.
- All BigCommerce access tokens stay server-side; encrypt before DB storage.
- Do not use `middleware.ts` for embed gating — use `proxy.ts`.
- Billing, auth, webhook, and entitlement checks are always server-side.
- Reuse documented patterns in `knowledge/` before inventing new ones.
- When a shared pattern changes, update `knowledge/` in the same task as the code.
- `content/` is public-facing product content (docs, changelogs, guides) — not internal memory.
- `knowledge/` is internal developer/AI memory — not user-facing.

## Path Conventions (Important)

Knowledge files are at the repo root under `knowledge/`. Apps live under `apps/[app-name]/`.

From inside an app (`apps/[app]/`), paths to knowledge are `../../knowledge/`.
From inside a package (`packages/[pkg]/`), paths to knowledge are `../../knowledge/`.

App docs (product details, API surfaces, task progress) live inside each app under `docs/`.

## Memory Policy

| What changed             | Where to update                              |
| ------------------------ | -------------------------------------------- |
| Cross-app pattern        | `knowledge/` — same task as the code         |
| App-specific behavior    | `apps/[app]/docs/` — app's own docs folder   |
| Architecture decision    | `knowledge/decisions/` — new ADR             |
| Repo structure change    | This file (`CLAUDE.md`) at root              |
| App config / commands    | `apps/[app]/CLAUDE.md`                       |

Never store transcripts, long logs, or transient task state here.
