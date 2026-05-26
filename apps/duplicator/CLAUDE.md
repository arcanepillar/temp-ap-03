# Page Duplicator — Claude Instructions

> You are working in `apps/duplicator/`. Knowledge files are at `../../knowledge/`.
> Always read the repo root `CLAUDE.md` first if you have not done so this session.

## App Summary

Embedded BigCommerce admin app for page and widget duplication. Merchants duplicate pages,
widgets, layouts, and snapshots within the selected channel. Cross-channel duplication is
currently rejected server-side and preserved only as deferred historical notes. Monetized via BC
Unified Billing.

## Repo Map

- `app/` — React SPA screens and app-specific UI components
- `src/server/` — Hono server, API routes, embed gating, and static asset serving
- `src/client/components/page-duplicator/` — main embedded app UI
- `lib/auth.ts`, `lib/security.ts` — auth and session helpers
- `lib/services/` — BigCommerce API helpers and duplication service layer
- `lib/db.ts`, `lib/prisma.ts`, `prisma/schema.prisma` — persistence and Prisma
- `lib/generated/prisma` — Prisma client output (do not edit)
- `hooks/` — SWR hooks: plan, billing, history, channels, entities, snapshots
- `types/` — shared API and UI contracts
- `__tests__/` — Vitest coverage for service-layer logic
- `docs/` — app-specific product docs (overview, features, API surface, integration todos)

## Commands

```bash
pnpm dev
pnpm lint
pnpm test
pnpm test:coverage
pnpm typecheck
pnpm build        # prisma generate + prisma migrate deploy + Vite client/server build (side-effectful)
pnpm build:hono   # Vite client/server build without DB migration deploy
pnpm smoke:hono
pnpm exec prisma generate
```

Use `pnpm lint` for light validation. Only run `pnpm build` when DB migration is intentional.

## Conventions

- Hono serves the API and Vite React SPA.
- Route handlers live under `src/server/routes/**`.
- Auth all server routes with `getSessionFromRequest(request)`.
- BigCommerce access tokens server-side only; encrypt before DB storage.
- Prisma client in `lib/generated/prisma`.
- All code must be commented at a senior-developer level: JSDoc/TSDoc on every function, method,
  class, and module explaining what it does and why. Inside function bodies, comment any
  BigCommerce-specific gotchas, non-obvious invariants, workarounds, or subtle control flow.
  Comment intent and the why — not line-by-line mechanics. Do not remove this rule.

## Required Env

`CLIENT_ID`, `CLIENT_SECRET`, `AUTH_CALLBACK`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`, `DATABASE_URL`

## Optional Env

`API_URL`, `LOGIN_URL`, `BIGCOMMERCE_FRAME_ANCESTORS`, `BC_PLAN_ID_STARTER`, `BC_PLAN_ID_PRO`,
`BC_PLAN_ID_PLUS`, `BC_APPLICATION_ID`, `BC_PARTNER_ACCOUNT_UUID`, `BC_ACCOUNT_API_TOKEN`,
`BC_UNIFIED_BILLING_API_URL`, `ENFORCE_EMBED_CHECK`

Key flags:
- `ENFORCE_EMBED_CHECK=true` — enables iframe gating in the Hono HTML gate; omit/other = bypass (dev default)
- `AUTH_CALLBACK` — affects cookie security and trusted-origin checks
- `bc_app_session` — session cookie name

## Validation

- Docs/config/light refactors: `pnpm lint`
- Duplication or plan logic: `pnpm test` and `pnpm lint`
- DB-affecting validation: `pnpm build` (intentional only)

## Task-Based Knowledge (load only what applies)

| Task                            | Read                                                          |
| ------------------------------- | ------------------------------------------------------------- |
| Auth / install / session        | `../../knowledge/bigcommerce/auth-session.md`                |
| Embed security / iframe         | `../../knowledge/bigcommerce/embed-security.md`              |
| Env vars                        | `../../knowledge/bigcommerce/env-and-secrets.md`             |
| Billing / webhooks              | `../../knowledge/bigcommerce/billing-webhooks.md`            |
| BC pages or content API         | `../../knowledge/bigcommerce/content-api-patterns.md`        |
| Hono / Vite runtime             | `../../knowledge/decisions/0007-hono-vite-embedded-apps.md`  |
| Prisma / DB                     | `../../knowledge/platform/prisma-patterns.md`                |
| Testing                         | `../../knowledge/platform/testing-strategy.md`               |

## App Docs

- `docs/overview.md` — feature areas and plan tiers
- `docs/features.md` — feature detail
- `docs/api-surface.md` — full route inventory
- `docs/data-model.md` — Prisma model reference
- `docs/monorepo-integration.md` — monorepo integration todos
- `docs/progress/current-task.md` — current or last task state

## Memory Policy

- After each task: update `docs/progress/current-task.md`
- App-specific durable findings: update `docs/`
- Shared pattern changes: update `../../knowledge/` in the same task
- This file: only when stable repo-wide rules change
