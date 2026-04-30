<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your
training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code.
Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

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
own route under `app/(features)/`.

## Repo Map

- `app/` — App Router pages and route handlers
- `app/components/page-duplicator/` — main embedded app UI
- `lib/auth.ts`, `lib/security.ts`, `proxy.ts` — auth, session, embed gating
- `lib/services/` — BigCommerce API helpers and duplication service layer
- `lib/db.ts`, `lib/prisma.ts`, `prisma/schema.prisma` — persistence and Prisma
- `hooks/` — SWR hooks: plan, billing, history, channels, entities, snapshots
- `types/` — shared API and UI contracts
- `__tests__/` — Vitest service-layer coverage

## Commands

- `npm run dev`
- `npm run lint`
- `npm run test`
- `npm run test:coverage`
- `npm run build` — `prisma generate + prisma migrate deploy + next build` (side-effectful)
- `npx prisma generate`

## Conventions

- Route handlers in `app/api/**`. Use `proxy.ts` — never `middleware.ts`.
- Auth all server routes with `getSession(request)`.
- BigCommerce access tokens server-side only; encrypt before DB storage.
- Prisma client in `lib/generated/prisma`.

## Constraints

- Required env: `CLIENT_ID`, `CLIENT_SECRET`, `AUTH_CALLBACK`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`, `DATABASE_URL`
- Optional env: `API_URL`, `LOGIN_URL`, `BIGCOMMERCE_FRAME_ANCESTORS`, `BC_PLAN_ID_STARTER`, `BC_PLAN_ID_PRO`, `BC_PLAN_ID_PLUS`, `BC_APPLICATION_ID`, `BC_PARTNER_ACCOUNT_UUID`, `BC_ACCOUNT_API_TOKEN`, `BC_UNIFIED_BILLING_API_URL`, `ENFORCE_EMBED_CHECK`
- Session cookie: `bc_app_session`
- `npm run build` is side-effectful — runs DB migrations

## Validation

- Light: `npm run lint`
- Logic: `npm run test` and `npm run lint`
- DB: `npm run build` (intentional only)

## Task-Based Knowledge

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

## Memory Policy

- After each task: update `docs/progress/current-task.md`
- App-specific durable findings: update `docs/`
- Shared pattern changes: update `../../knowledge/` in the same task
- This file: only when stable repo-wide agent rules change
