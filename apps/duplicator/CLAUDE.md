# Page Duplicator — Claude Instructions

> You are working in `apps/duplicator/`. Knowledge files are at `../../knowledge/`.
> Always read the repo root `CLAUDE.md` first if you have not done so this session.

## App Summary

Embedded BigCommerce admin app for page and widget duplication. Merchants duplicate pages,
widgets, layouts, and snapshots within or across channels. Monetized via BC Unified Billing.

## Repo Map

- `app/` — App Router pages and route handlers
- `app/components/page-duplicator/` — main embedded app UI
- `lib/auth.ts`, `lib/security.ts`, `proxy.ts` — auth, session, embed gating
- `lib/services/` — BigCommerce API helpers and duplication service layer
- `lib/db.ts`, `lib/prisma.ts`, `prisma/schema.prisma` — persistence and Prisma
- `lib/generated/prisma` — Prisma client output (do not edit)
- `hooks/` — SWR hooks: plan, billing, history, channels, entities, snapshots
- `types/` — shared API and UI contracts
- `__tests__/` — Vitest coverage for service-layer logic
- `docs/` — app-specific product docs (overview, features, API surface, integration todos)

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
- Auth all server routes with `getSession(request)`.
- BigCommerce access tokens server-side only; encrypt before DB storage.
- Prisma client in `lib/generated/prisma`.
- New or substantially changed code: add a brief comment where control flow, billing/state
  transitions, or data invariants are not obvious. Comment intent, not mechanics.

## Required Env

`CLIENT_ID`, `CLIENT_SECRET`, `AUTH_CALLBACK`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`, `DATABASE_URL`

## Optional Env

`API_URL`, `LOGIN_URL`, `BIGCOMMERCE_FRAME_ANCESTORS`, `BC_PLAN_ID_STARTER`, `BC_PLAN_ID_PRO`,
`BC_PLAN_ID_PLUS`, `BC_APPLICATION_ID`, `BC_PARTNER_ACCOUNT_UUID`, `BC_ACCOUNT_API_TOKEN`,
`BC_UNIFIED_BILLING_API_URL`, `ENFORCE_EMBED_CHECK`

Key flags:
- `ENFORCE_EMBED_CHECK=true` — enables iframe gating via `proxy.ts`; omit/other = bypass (dev default)
- `AUTH_CALLBACK` — affects cookie security and trusted-origin checks
- `bc_app_session` — session cookie name

## Validation

- Docs/config/light refactors: `npm run lint`
- Duplication or plan logic: `npm run test` and `npm run lint`
- DB-affecting validation: `npm run build` (intentional only)

## Task-Based Knowledge (load only what applies)

| Task                            | Read                                                          |
| ------------------------------- | ------------------------------------------------------------- |
| Auth / install / session        | `../../knowledge/bigcommerce/auth-session.md`                |
| Embed security / iframe         | `../../knowledge/bigcommerce/embed-security.md`              |
| Env vars                        | `../../knowledge/bigcommerce/env-and-secrets.md`             |
| Billing / webhooks              | `../../knowledge/bigcommerce/billing-webhooks.md`            |
| BC pages or content API         | `../../knowledge/bigcommerce/content-api-patterns.md`        |
| Next.js patterns                | `../../knowledge/platform/nextjs-patterns.md`                |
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
