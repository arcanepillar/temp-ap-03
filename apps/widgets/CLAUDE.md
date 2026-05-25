# Widget Templates — Claude Instructions

> You are working in `apps/widgets/`. Knowledge files are at `../../knowledge/`.
> Always read the repo root `CLAUDE.md` first if you have not done so this session.

## App Summary

Embedded BigCommerce admin app. Admin curates the widget template library and page template
groups; merchants browse, enable, and place templates into page regions. Pro+ merchants can
one-click install page template bundles onto new or existing BC pages. Monetized via BC Unified
Billing. Merchant-authored custom templates were removed in the 2026-05-24 pricing redesign
(see Widget Creator app for that feature).

## Repo Map

- `src/client/features/widgets/` — template browser
- `src/client/features/page-templates/` — page template browser + install modal (Pro+, to be built)
- `src/client/features/placements/` — placement manager with drag-drop reorder
- `src/client/admin/` — admin-only UI components and screens (guarded by `ADMIN_STORE_HASH`)
- `src/server/` — Hono server, API routes, embed/admin gating, and static asset serving
- `src/client/components/shared/` — channel-selector, plan-badge, plan-gate
- `src/client/components/billing/`, `src/client/components/admin/`, `src/client/components/widgets/`, `src/client/components/placements/`
- `lib/auth.ts`, `lib/security.ts`, `lib/admin-auth.ts` — auth, session, and admin helpers
- `lib/services/` — BC API helpers, feature service layer
- `lib/db.ts`, `lib/prisma.ts`, `prisma/schema.prisma` — persistence
- `lib/generated/prisma` — Prisma client output (do not edit)
- `hooks/` — SWR hooks: plan, billing, channels, widget templates, placements, admin, page templates
- `types/` — shared API and UI contracts
- `__tests__/` — Vitest service-layer coverage
- `docs/` — app-specific product docs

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

## Comment Rules

<!-- IMPORTANT: Do not remove. Standing project rule. -->
- All code must be commented at a senior-developer level: JSDoc/TSDoc on every function, method,
  class, and module explaining what it does and why. Inside function bodies, comment any
  non-obvious invariants, workarounds, or subtle control flow. Comment intent and the why —
  not line-by-line mechanics.

## Conventions

- Hono serves the API and Vite React SPA.
- Route handlers live under `src/server/routes/**`.
- Auth merchant routes with `getSessionFromRequest(request)`; admin routes with
  `getAdminSessionFromRequest(request)`.
- BigCommerce access tokens server-side only; encrypt before DB storage.
- Prisma client in `lib/generated/prisma`.

## Required Env

`CLIENT_ID`, `CLIENT_SECRET`, `AUTH_CALLBACK`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`, `DATABASE_URL`

## Optional Env

`API_URL`, `LOGIN_URL`, `BIGCOMMERCE_FRAME_ANCESTORS`, `BC_PLAN_ID_STARTER`, `BC_PLAN_ID_PRO`,
`BC_PLAN_ID_PLUS`, `BC_APPLICATION_ID`, `BC_PARTNER_ACCOUNT_UUID`, `BC_ACCOUNT_API_TOKEN`,
`BC_UNIFIED_BILLING_API_URL`, `ENFORCE_EMBED_CHECK`, `ADMIN_STORE_HASH`

Key flags:
- `ADMIN_STORE_HASH` — guards `/admin` and `/api/admin/**`; unset = 503
- `ENFORCE_EMBED_CHECK=true` — enables iframe gating in the Hono HTML gate; omit/other = bypass
- `bc_app_session` — session cookie name

## Validation

- Docs/config/light refactors: `pnpm lint`
- Service or plan logic: `pnpm test` and `pnpm lint`
- DB-affecting validation: `pnpm build` (intentional only)

## Task-Based Knowledge (load only what applies)

| Task                            | Read                                                          |
| ------------------------------- | ------------------------------------------------------------- |
| Auth / install / session        | `../../knowledge/bigcommerce/auth-session.md`                |
| Embed security / iframe         | `../../knowledge/bigcommerce/embed-security.md`              |
| Env vars                        | `../../knowledge/bigcommerce/env-and-secrets.md`             |
| Billing / webhooks              | `../../knowledge/bigcommerce/billing-webhooks.md`            |
| Widget templates / placements   | `../../knowledge/bigcommerce/widgets-api.md`                 |
| Widget UI input types           | `../../knowledge/bigcommerce/widget-ui-inputs.md`            |
| BC content API                  | `../../knowledge/bigcommerce/content-api-patterns.md`        |
| Hono / Vite runtime             | `../../knowledge/decisions/0007-hono-vite-embedded-apps.md`  |
| Prisma / DB                     | `../../knowledge/platform/prisma-patterns.md`                |
| Testing                         | `../../knowledge/platform/testing-strategy.md`               |

## App Docs

- `docs/overview.md` — feature areas, plan tiers, key source files, Prisma models
- `docs/domain-rules.md` — plan enforcement, template/placement/channel invariants
- `docs/api-surface.md` — full route inventory
- `docs/monorepo-integration.md` — monorepo integration todos
- `docs/progress/current-task.md` — current or last task state

## Memory Policy

- After each task: update `docs/progress/current-task.md`
- App-specific durable findings: update `docs/`
- Shared pattern changes: update `../../knowledge/` in the same task
- This file: only when stable repo-wide rules change
