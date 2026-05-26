# Widget Creator — Agent Operating Notes

> You are in `apps/widget-creator/`. Knowledge is at `../../knowledge/`.

## Read First

1. `../../knowledge/architecture.md`
2. `../../knowledge/working-rules.md`
3. Task-filtered domain docs below
4. `docs/`

## App Summary

BigCommerce embedded app where merchants create, edit, publish, place, and manage their own custom
widget templates. BigCommerce owns the current template body; the app stores UUIDs, metadata,
billing state, and plan-retained version snapshots for history/rollback.

## Repo Map

- `src/client/` — Vite React SPA screens and editor UI
- `src/server/` — Hono server, API routes, embed gating, and static asset serving
- `lib/services/merchant-templates.ts` — merchant widget lifecycle, BC sync, version snapshots
- `lib/services/placements.ts` — BigCommerce placement lifecycle
- `lib/billing/catalog.ts` — Widget Creator pricing, limits, and channel add-ons
- `prisma/schema.prisma` — app database schema
- `hooks/`, `types/`, `context/` — SPA data and session state

## Commands

- `pnpm dev`
- `pnpm lint`
- `pnpm test`
- `pnpm test:coverage`
- `pnpm typecheck`
- `pnpm build` — side-effectful (`prisma migrate deploy` + Vite client/server build)
- `pnpm build:hono` — Vite client/server build without DB migration deploy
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
- Billing env: `BC_PLAN_ID_STARTER`, `BC_PLAN_ID_PRO`, `BC_PLAN_ID_PLUS`, `BC_APPLICATION_ID`, `BC_PARTNER_ACCOUNT_UUID`, `BC_ACCOUNT_API_TOKEN`
- Optional env: `API_URL`, `LOGIN_URL`, `BIGCOMMERCE_FRAME_ANCESTORS`, `BC_UNIFIED_BILLING_API_URL`, `ENFORCE_EMBED_CHECK`
- Platform API sync env: `PLATFORM_API_URL`, `PLATFORM_API_TOKEN`
- Session cookie: `bc_app_session`
- BigCommerce access tokens stay server-side only.

## Plan Rules

- Free: 1 published widget, 1 channel, no version history, no import/export.
- Starter: 5 published widgets, all channels with 50% add-on pricing, last 3 versions.
- Pro: 25 published widgets, all channels with 50% add-on pricing, last 25 versions, import/export.
- Plus: 100 published widgets, all channels with 50% add-on pricing, last 100 versions, import/export.

## Task-Based Knowledge

| Task | Read |
| --- | --- |
| Auth / install / session | `../../knowledge/bigcommerce/auth-session.md` |
| Embed security / iframe | `../../knowledge/bigcommerce/embed-security.md` |
| Env vars | `../../knowledge/bigcommerce/env-and-secrets.md` |
| Billing / webhooks | `../../knowledge/bigcommerce/billing-webhooks.md` |
| Widget API | `../../knowledge/bigcommerce/widgets-api.md` |
| Hono / Vite runtime | `../../knowledge/decisions/0007-hono-vite-embedded-apps.md` |
| Prisma / DB | `../../knowledge/platform/prisma-patterns.md` |
| Testing | `../../knowledge/platform/testing-strategy.md` |
