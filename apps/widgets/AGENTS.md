<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your
training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code.
Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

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

- `app/(features)/widgets/`, `app/(features)/placements/`, `app/(features)/billing/` — merchant UI
- `app/admin/` — admin-only routes, guarded by `ADMIN_STORE_HASH`
- `lib/services/` — BC API helpers: admin-templates, channel-templates, placements, merchant-templates, plan-enforcer
- `lib/auth.ts`, `lib/admin-auth.ts`, `lib/security.ts`, `proxy.ts` — auth layers
- `lib/db.ts`, `lib/prisma.ts`, `prisma/schema.prisma` — persistence
- `hooks/` — SWR hooks
- `types/` — shared contracts
- `__tests__/` — Vitest service-layer coverage

## Commands

- `npm run dev`
- `npm run lint`
- `npm run test`
- `npm run test:coverage`
- `npm run build` — side-effectful (runs `prisma migrate deploy`)
- `npx prisma generate`

## Constraints

- Required env: `CLIENT_ID`, `CLIENT_SECRET`, `AUTH_CALLBACK`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`, `DATABASE_URL`
- Optional env: `API_URL`, `LOGIN_URL`, `BIGCOMMERCE_FRAME_ANCESTORS`, `BC_PLAN_ID_STARTER`, `BC_PLAN_ID_PRO`, `BC_PLAN_ID_PLUS`, `BC_APPLICATION_ID`, `BC_PARTNER_ACCOUNT_UUID`, `BC_ACCOUNT_API_TOKEN`, `BC_UNIFIED_BILLING_API_URL`, `ENFORCE_EMBED_CHECK`, `ADMIN_STORE_HASH`
- `ADMIN_STORE_HASH`: guards `/admin` and `/api/admin/**`; unset = 503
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
| Widget templates / placements   | `../../knowledge/bigcommerce/widgets-api.md`                 |
| Widget UI input types           | `../../knowledge/bigcommerce/widget-ui-inputs.md`            |
| Next.js patterns                | `../../knowledge/platform/nextjs-patterns.md`                |
| Prisma / DB                     | `../../knowledge/platform/prisma-patterns.md`                |
| Testing                         | `../../knowledge/platform/testing-strategy.md`               |

## Memory Policy

- After each task: update `docs/progress/current-task.md`
- App-specific durable findings: update `docs/`
- Shared pattern changes: update `../../knowledge/` in the same task
- This file: only when stable repo-wide agent rules change
