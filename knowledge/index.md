# Knowledge Index

- Scope: `workspace-shared`
- Status: `active`
- Last reviewed: `2026-04-29`

## Purpose

`knowledge/` is the shared internal memory layer for the Arcane & Pillar monorepo. It stores
durable cross-app patterns, architecture decisions, platform defaults, and bootstrap guidance.
It is not user-facing — user-facing content lives in `content/`.

## How To Use This Index

Start at the root `CLAUDE.md` (or `AGENTS.md`) — it defines the reading order and a task-based
map of which files to load. Only load what the current task requires.

## Core Docs (read for any significant task)

- [architecture.md](./architecture.md) — master monorepo architecture and platform spec
- [working-rules.md](./working-rules.md) — non-negotiable rules

## Domain Docs

### BigCommerce

- [bigcommerce/auth-session.md](./bigcommerce/auth-session.md) — install/load/uninstall/session lifecycle
- [bigcommerce/embed-security.md](./bigcommerce/embed-security.md) — proxy.ts, cookie, iframe trust rules
- [bigcommerce/env-and-secrets.md](./bigcommerce/env-and-secrets.md) — env var catalogue and secret handling
- [bigcommerce/billing-webhooks.md](./bigcommerce/billing-webhooks.md) — Unified Billing, webhook reconciliation
- [bigcommerce/unified-billing-api.md](./bigcommerce/unified-billing-api.md) — full Unified Billing API reference
- [bigcommerce/widgets-api.md](./bigcommerce/widgets-api.md) — widget templates and placements
- [bigcommerce/content-api-patterns.md](./bigcommerce/content-api-patterns.md) — BC Pages/Catalog API patterns
- [bigcommerce/widget-ui-inputs.md](./bigcommerce/widget-ui-inputs.md) — widget UI input type reference

### Platform

- [platform/nextjs-patterns.md](./platform/nextjs-patterns.md) — App Router conventions
- [platform/prisma-patterns.md](./platform/prisma-patterns.md) — schema and persistence patterns
- [platform/testing-strategy.md](./platform/testing-strategy.md) — coverage expectations and test approach

### Infrastructure

- [infra/railway.md](./infra/railway.md) — Railway deployment for CMS and BC apps
- [infra/cloudflare.md](./infra/cloudflare.md) — Cloudflare Pages, Workers, R2, D1
- [infra/caching.md](./infra/caching.md) — caching rules and TTL strategy
- [infra/deployment-runbook.md](./infra/deployment-runbook.md) — deployment procedures

### Bootstrap

- [bootstrap/new-bigcommerce-app.md](./bootstrap/new-bigcommerce-app.md) — playbook for new BC apps

## App Summaries

Cross-app context — read when decisions affect multiple apps or when integrating with another app.

- [apps/cms.md](./apps/cms.md) — Payload CMS: collections, API, media, deployment
- [apps/website.md](./apps/website.md) — Marketing website: routing, CMS integration, Cloudflare
- [apps/duplicator.md](./apps/duplicator.md) — Page Duplicator app: features, data model, billing
- [apps/widgets.md](./apps/widgets.md) — Widget Templates app: features, admin panel, billing
- [apps/billing-server.md](./apps/billing-server.md) — Local BC billing test server: capabilities, usage

## Package Docs

- [packages/content-client.md](./packages/content-client.md) — @arcane/content-client API
- [packages/ui.md](./packages/ui.md) — @arcane/ui component library
- [packages/planned.md](./packages/planned.md) — planned shared packages and extraction criteria

## Decisions

- [decisions/decision-log.md](./decisions/decision-log.md) — workspace-wide decision log
- [decisions/0001-documentation-knowledge-split.md](./decisions/0001-documentation-knowledge-split.md)
- [decisions/0002-parent-shared-knowledge-root.md](./decisions/0002-parent-shared-knowledge-root.md)
- [decisions/0003-monorepo-migration.md](./decisions/0003-monorepo-migration.md) — move to pnpm monorepo

## Ownership Rules

| Location            | Owns                                                              |
| ------------------- | ----------------------------------------------------------------- |
| `knowledge/`        | Cross-app patterns, architecture decisions, platform defaults     |
| `apps/[app]/docs/`  | App-specific product docs, feature specs, API surfaces            |
| `packages/`         | Shared runtime code (only after patterns stabilize)              |
| `content/`          | Public-facing changelogs, user docs, and guides                   |

## Maintenance Rules

- Update `knowledge/` when a reusable behavior changes — same task as the code.
- Update `apps/[app]/docs/` when one app's product behavior changes.
- Use `knowledge/decisions/` when a workspace-wide pattern changes durably.
- Remove stale guidance when superseded; leave a note pointing to the replacement.
- Never store task history, transcripts, or current-task notes here.
