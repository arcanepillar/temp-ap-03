# Widget Templates App — Agent Operating Notes

> You are in `apps/widgets/`. Knowledge is at `../../knowledge/`.

## Read First (in order)

1. `../../knowledge/architecture.md` — full platform architecture
2. `../../knowledge/working-rules.md` — non-negotiable rules
3. Task-filtered domain docs (see table below — read only what applies)
4. App docs in `docs/` — product behavior and feature specs
5. `docs/progress/current-task.md` — current task state

## App Summary

Widget Templates app for BigCommerce. Merchants browse and enable admin-curated widget templates,
manage placements in page regions, and (Plus+) create custom widget templates. Admin panel manages
template definitions and version tracking. Billing via BigCommerce Unified Billing.

## Repo Map

- `src/client/features/widgets/`, `src/client/features/placements/` — merchant UI screens
- `src/client/admin/` — admin-only UI components and screens, guarded by `ADMIN_STORE_HASH`
- `src/server/` — Hono server, API routes, embed/admin gating, and static asset serving
- `lib/services/` — BC API helpers: admin-templates, channel-templates, placements, merchant-templates, plan-enforcer
- `lib/auth.ts`, `lib/admin-auth.ts`, `lib/security.ts` — auth layers
- `lib/db.ts`, `lib/prisma.ts`, `prisma/schema.prisma` — persistence
- `hooks/` — SWR hooks
- `types/` — shared contracts
- `__tests__/` — Vitest service-layer coverage

## Commands

- `pnpm dev`
- `pnpm lint`
- `pnpm test`
- `pnpm test:coverage`
- `pnpm typecheck`
- `pnpm build` — side-effectful (`prisma migrate deploy` + Vite client/server build + Hono typecheck)
- `pnpm build:hono` — Vite client/server build + Hono typecheck without DB migration deploy
- `pnpm smoke:hono`
- `pnpm exec prisma generate`

## Comment Rules

<!-- IMPORTANT: Do not remove. Standing project rule. -->
- All code must be commented at a senior-developer level: JSDoc/TSDoc on every function, method,
  class, and module explaining what it does and why. Inside function bodies, comment any
  non-obvious invariants, workarounds, or subtle control flow. Comment intent and the why —
  not line-by-line mechanics.

## Constraints

- Required env: `CLIENT_ID`, `CLIENT_SECRET`, `AUTH_CALLBACK`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`, `DATABASE_URL`
- Optional env: `API_URL`, `LOGIN_URL`, `BIGCOMMERCE_FRAME_ANCESTORS`, `BC_PLAN_ID_STARTER`, `BC_PLAN_ID_PRO`, `BC_PLAN_ID_PLUS`, `BC_APPLICATION_ID`, `BC_PARTNER_ACCOUNT_UUID`, `BC_ACCOUNT_API_TOKEN`, `BC_UNIFIED_BILLING_API_URL`, `ENFORCE_EMBED_CHECK`, `ADMIN_STORE_HASH`
- Platform API sync env: `PLATFORM_API_URL`, `PLATFORM_API_TOKEN`
- `ADMIN_STORE_HASH`: guards `/admin` and `/api/admin/**`; unset = 503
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
| Widget templates / placements   | `../../knowledge/bigcommerce/widgets-api.md`                 |
| Widget UI input types           | `../../knowledge/bigcommerce/widget-ui-inputs.md`            |
| Hono / Vite runtime             | `../../knowledge/decisions/0007-hono-vite-embedded-apps.md`  |
| Prisma / DB                     | `../../knowledge/platform/prisma-patterns.md`                |
| Testing                         | `../../knowledge/platform/testing-strategy.md`               |

## Memory Policy

- After each task: update `docs/progress/current-task.md`
- App-specific durable findings: update `docs/`
- Shared pattern changes: update `../../knowledge/` in the same task
- This file: only when stable repo-wide agent rules change
