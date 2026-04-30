# Widget Templates — Claude Instructions

> You are working in `apps/widgets/`. Knowledge files are at `../../knowledge/`.
> Always read the repo root `CLAUDE.md` first if you have not done so this session.

## App Summary

Embedded BigCommerce admin app. Admin curates widget template library; merchants browse, enable,
and place templates into page regions. Plus-tier merchants create custom templates. Monetized
via BC Unified Billing.

## Repo Map

- `app/(features)/widgets/` — template browser and merchant template editor
- `app/(features)/placements/` — placement manager with drag-drop reorder
- `app/(features)/billing/` — billing page
- `app/admin/` — admin-only routes (guarded by `ADMIN_STORE_HASH`)
- `app/components/shared/` — channel-selector, plan-badge, plan-gate
- `app/components/billing/`, `app/components/admin/`, `app/components/widgets/`, `app/components/placements/`
- `lib/auth.ts`, `lib/security.ts`, `lib/admin-auth.ts`, `proxy.ts` — auth, session, admin guard, embed gating
- `lib/services/` — BC API helpers, feature service layer
- `lib/db.ts`, `lib/prisma.ts`, `prisma/schema.prisma` — persistence
- `lib/generated/prisma` — Prisma client output (do not edit)
- `hooks/` — SWR hooks: plan, billing, channels, widget templates, placements, admin, merchant templates
- `types/` — shared API and UI contracts
- `__tests__/` — Vitest service-layer coverage
- `docs/` — app-specific product docs

## Commands

```bash
npm run dev
npm run lint
npm run test
npm run test:coverage
npm run build        # prisma generate + prisma migrate deploy + next build (side-effectful)
npx prisma generate
```

Use `npm run lint` for light validation. Only run `npm run build` when DB migration is intentional.

## Conventions

- Next.js 16 App Router. Read `node_modules/next/dist/docs/` before framework changes.
- Route handlers in `app/api/**`. Use `proxy.ts` — not `middleware.ts`.
- Auth merchant routes with `getSession(request)`; admin routes with `getAdminSession(request)`.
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
- `ENFORCE_EMBED_CHECK=true` — enables iframe gating via `proxy.ts`; omit/other = bypass
- `bc_app_session` — session cookie name

## Validation

- Docs/config/light refactors: `npm run lint`
- Service or plan logic: `npm run test` and `npm run lint`
- DB-affecting validation: `npm run build` (intentional only)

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
| Next.js patterns                | `../../knowledge/platform/nextjs-patterns.md`                |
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
