# Page Duplicator — Agent Operating Notes

> You are in `apps/duplicator/`. Knowledge is at `../../knowledge/`.

## Read First (in order)

1. `../../knowledge/architecture.md` — full platform architecture
2. `../../knowledge/working-rules.md` — non-negotiable rules
3. Task-filtered domain docs (read only what applies — see table below)
4. `docs/` — app-specific product docs
5. `docs/progress/current-task.md` — current task state

## App Summary

Embedded BigCommerce admin app for page and widget duplication. Ships: duplicate, widget editor,
rearrange, multi-page, compare, layouts, history, restore, and billing. Each workflow lives on its
own route in the Hono-served React SPA.

## Repo Map

- `app/` — React SPA screens and app-specific UI components
- `src/server/` — Hono server, API routes, embed gating, and static asset serving
- `src/client/components/page-duplicator/` — main embedded app UI
- `lib/auth.ts`, `lib/security.ts` — auth and session helpers
- `lib/services/` — BigCommerce API helpers and duplication service layer
- `lib/db.ts`, `lib/prisma.ts`, `prisma/schema.prisma` — persistence and Prisma
- `hooks/` — SWR hooks: plan, billing, history, channels, entities, snapshots
- `types/` — shared API and UI contracts
- `__tests__/` — Vitest service-layer coverage

## Commands

- `pnpm dev`
- `pnpm lint`
- `pnpm test`
- `pnpm test:coverage`
- `pnpm typecheck`
- `pnpm build` — `prisma generate + prisma migrate deploy + Vite client/server build + Hono typecheck` (side-effectful)
- `pnpm build:hono` — Vite client/server build + Hono typecheck without DB migration deploy
- `pnpm smoke:hono`
- `pnpm exec prisma generate`

## Comment Rules

<!-- IMPORTANT: Do not remove. Standing project rule. -->
- All code must be commented at a senior-developer level: JSDoc/TSDoc on every function, method,
  class, and module explaining what it does and why. Inside function bodies, comment any
  non-obvious invariants, workarounds, or subtle control flow. Comment intent and the why —
  not line-by-line mechanics.

## Conventions

- Route handlers live under `src/server/routes/**` and are mounted by the Hono app.
- Auth all server routes with `getSessionFromRequest(request)`.
- BigCommerce access tokens server-side only; encrypt before DB storage.
- Prisma client in `lib/generated/prisma`.

## Constraints

- Required env: `CLIENT_ID`, `CLIENT_SECRET`, `AUTH_CALLBACK`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`, `DATABASE_URL`
- Optional env: `API_URL`, `LOGIN_URL`, `BIGCOMMERCE_FRAME_ANCESTORS`, `BC_PLAN_ID_STARTER`, `BC_PLAN_ID_PRO`, `BC_PLAN_ID_PLUS`, `BC_APPLICATION_ID`, `BC_PARTNER_ACCOUNT_UUID`, `BC_ACCOUNT_API_TOKEN`, `BC_UNIFIED_BILLING_API_URL`, `ENFORCE_EMBED_CHECK`
- Platform API sync env: `PLATFORM_API_URL`, `PLATFORM_API_TOKEN`
- Session cookie: `bc_app_session`
- `pnpm build` is side-effectful — runs DB migrations

## Validation

- Light: `pnpm lint`
- Logic: `pnpm test` and `pnpm lint`
- DB: `pnpm build` (intentional only)

## Task-Based Knowledge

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

## Memory Policy

- After each task: update `docs/progress/current-task.md`
- App-specific durable findings: update `docs/`
- Shared pattern changes: update `../../knowledge/` in the same task
- This file: only when stable repo-wide agent rules change
