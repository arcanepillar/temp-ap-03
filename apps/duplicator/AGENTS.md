<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Page Duplicator — Agent Operating Notes

## Read First (in order)

1. `../knowledge/00-overview.md`
2. `../knowledge/01-working-rules.md`
3. Relevant domain docs — read only what applies to the task:
   - `../knowledge/bigcommerce/auth-session.md`
   - `../knowledge/bigcommerce/embed-security.md`
   - `../knowledge/bigcommerce/env-and-secrets.md`
   - `../knowledge/bigcommerce/billing-webhooks.md`
   - `../knowledge/bigcommerce/content-api-patterns.md`
   - `../knowledge/platform/nextjs-patterns.md`
   - `../knowledge/platform/prisma-patterns.md`
   - `../knowledge/platform/testing-strategy.md`
4. App docs: `../apps/page-duplicator/`
5. `../apps/page-duplicator/progress/current-task.md`

## App Summary

An embedded BigCommerce admin tool centered on page-widget duplication. Ships as a small feature
suite: duplicate, widget editor, rearrange, multi-page, compare, layouts, history, restore, and
billing. Each workflow lives on its own route under `app/(features)/`.

## Repo Map
- `app/`: App Router pages and route handlers.
- `app/components/page-duplicator/`: main embedded app UI.
- `lib/auth.ts`, `lib/security.ts`, `proxy.ts`: auth, session, embed gating.
- `lib/services/`: BigCommerce API helpers and duplication logic.
- `lib/db.ts`, `lib/prisma.ts`, `prisma/schema.prisma`: persistence and Prisma wiring.
- `hooks/`: SWR client hooks for plan, billing, history, channels, entities, and snapshots.
- `types/`: shared API and UI contracts.
- `__tests__/`: Vitest coverage for service-layer logic.

## Commands
- `npm run dev`
- `npm run lint`
- `npm run test`
- `npm run test:coverage`
- `npm run build` (`prisma generate && prisma migrate deploy && next build`)
- `npx prisma generate`

## Conventions
- Use App Router route handlers in `app/api/**`.
- Use `proxy.ts`, not `middleware.ts`.
- Authenticate server routes with `getSession(request)`.
- Keep BigCommerce access tokens server-side only; they are encrypted before storage.
- Prefer shared types from `types/**` and service helpers from `lib/services/**`.
- Keep the Prisma client output in `lib/generated/prisma`.
- New or substantially changed code should include brief senior-level comments where the
  control flow, ownership, billing/state transitions, or data invariants are not obvious
  from the code itself. Do not narrate line-by-line mechanics; comment the intent and the
  non-obvious constraint.

## Constraints
- Required env: `CLIENT_ID`, `CLIENT_SECRET`, `AUTH_CALLBACK`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`, `DATABASE_URL`.
- Optional env: `API_URL`, `LOGIN_URL`, `BIGCOMMERCE_FRAME_ANCESTORS`, `BC_PLAN_ID_STARTER`, `BC_PLAN_ID_PRO`, `BC_PLAN_ID_PLUS`, `BC_APPLICATION_ID`, `BC_PARTNER_ACCOUNT_UUID`, `BC_ACCOUNT_API_TOKEN`, `BC_UNIFIED_BILLING_API_URL`, `ENFORCE_EMBED_CHECK`.
- `AUTH_CALLBACK` affects cookie security and trusted-origin checks.
- `bc_app_session` is the session cookie name.
- `npm run build` is side-effectful because it runs `prisma migrate deploy`.

## Validation
- Docs/config/light refactors: `npm run lint`
- Duplication or plan logic: `npm run test` and `npm run lint`
- Only run `npm run build` when you intentionally want DB-backed build validation

## Memory Policy
- After each task, update `../apps/page-duplicator/progress/current-task.md`.
- Update `../apps/page-duplicator/**` for durable app-specific knowledge.
- Update `../knowledge/**` when a shared pattern changes (same task as code).
- Update this file only when stable repo-wide rules change.
