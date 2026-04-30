# Arcane & Pillar — Monorepo Agent Rules

This workspace builds BigCommerce-only embedded apps, a marketing website, and a headless CMS
under a single pnpm monorepo. All apps target BigCommerce merchants.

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

## Required Reading Order

Before working in any app:

1. `knowledge/architecture.md` — full platform architecture (read before any structural decision)
2. `knowledge/working-rules.md` — non-negotiable rules
3. The target app's `AGENTS.md` — app-specific agent rules, read order, and constraints
4. Task-filtered knowledge files only — do not read all of `knowledge/` by default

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

## Rules

- BigCommerce only. No Shopify, no generic e-commerce patterns.
- All BigCommerce access tokens stay server-side; encrypt before DB storage.
- Do not use `middleware.ts` for embed gating in Next.js apps — use `proxy.ts`.
- Billing, auth, webhook, and entitlement checks are always server-side.
- Reuse documented patterns before inventing new ones.
- When a shared pattern changes, update `knowledge/` in the same task as the code.
- App docs (product details, feature specs, current task) live in `apps/[app]/docs/`.
- `content/` is public-facing content for users — not internal AI memory.
- `knowledge/` is internal developer/AI memory — not user-facing.

## Path Conventions

From `apps/[app]/` → knowledge is at `../../knowledge/`
From `packages/[pkg]/` → knowledge is at `../../knowledge/`

## Documentation Policy

- `knowledge/` captures durable cross-app patterns and architecture decisions.
- `apps/[app]/docs/` captures app-specific product behavior and feature specs.
- `knowledge/decisions/` captures workspace-wide ADRs.
- Code is the final source of truth; `knowledge/` captures the reasoning.
- Never store transcripts, long logs, or transient state in `knowledge/`.
