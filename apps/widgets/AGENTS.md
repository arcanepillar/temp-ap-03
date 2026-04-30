<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your
training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code.
Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Widget Templates App

## Read First

1. `../knowledge/00-overview.md` — workspace purpose and defaults
2. `../knowledge/01-working-rules.md` — non-negotiable rules and decision guidelines
3. Relevant domain docs (read only what applies to the current task):
   - `../knowledge/bigcommerce/auth-session.md`
   - `../knowledge/bigcommerce/embed-security.md`
   - `../knowledge/bigcommerce/env-and-secrets.md`
   - `../knowledge/bigcommerce/billing-webhooks.md`
   - `../knowledge/bigcommerce/widgets-api.md`
   - `../knowledge/bigcommerce/content-api-patterns.md`
   - `../knowledge/platform/nextjs-patterns.md`
   - `../knowledge/platform/prisma-patterns.md`
   - `../knowledge/platform/testing-strategy.md`
4. App docs (read what applies):
   - `../apps/widgets/overview.md`
   - `../apps/widgets/domain-rules.md`
   - `../apps/widgets/api-surface.md`
5. `../apps/widgets/progress/current-task.md` — current task state

## App Summary

Widget Templates app for BigCommerce. Merchants browse and enable admin-curated widget templates,
manage placements in page regions, and (Plus+) create custom widget templates. Admin panel manages
template definitions and version tracking. Billing via BigCommerce Unified Billing.

## Repo Map

- `app/(features)/widgets/`, `app/(features)/placements/`, `app/(features)/billing/`: merchant UI
- `app/admin/`: admin-only routes, guarded by `ADMIN_STORE_HASH`
- `lib/services/`: BC API helpers — admin-templates, channel-templates, placements, merchant-templates, plan-enforcer
- `lib/auth.ts`, `lib/admin-auth.ts`, `lib/security.ts`, `proxy.ts`: auth layers
- `lib/db.ts`, `lib/prisma.ts`, `prisma/schema.prisma`: persistence
- `hooks/`: SWR hooks — templates, placements, admin, merchant, plan, billing, channels
- `types/`: shared contracts
- `__tests__/`: Vitest service-layer coverage

## Commands

- `npm run dev`
- `npm run lint`
- `npm run test`
- `npm run test:coverage`
- `npm run build` (`prisma generate && prisma migrate deploy && next build`)
- `npx prisma generate`

## Constraints

- Required env: `CLIENT_ID`, `CLIENT_SECRET`, `AUTH_CALLBACK`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`, `DATABASE_URL`
- Optional env: `API_URL`, `LOGIN_URL`, `BIGCOMMERCE_FRAME_ANCESTORS`, `BC_PLAN_ID_STARTER`, `BC_PLAN_ID_PRO`, `BC_PLAN_ID_PLUS`, `BC_APPLICATION_ID`, `BC_PARTNER_ACCOUNT_UUID`, `BC_ACCOUNT_API_TOKEN`, `BC_UNIFIED_BILLING_API_URL`, `ENFORCE_EMBED_CHECK`, `ADMIN_STORE_HASH`
- `ADMIN_STORE_HASH`: guards `/admin` and `/api/admin/**`; unset = 503
- `bc_app_session` is the session cookie name
- `npm run build` is side-effectful (runs `prisma migrate deploy`)

## Validation

- Docs/config/light refactors: `npm run lint`
- Service or plan logic: `npm run test` and `npm run lint`
- Only run `npm run build` when DB-affecting validation is intentional
