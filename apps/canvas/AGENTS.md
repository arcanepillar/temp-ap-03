# Canvas — Agent Operating Notes

> You are in `apps/canvas/`. Knowledge is at `../../knowledge/`.

## Read First (in order)

1. `../../knowledge/architecture.md` — full platform architecture
2. `../../knowledge/working-rules.md` — non-negotiable rules
3. Task-filtered domain docs (read only what applies — see table below)
4. `docs/` — app-specific product docs

## App Summary

Embedded BigCommerce admin app providing a visual drag-and-drop page editor built on GrapesJS.
Canonical GrapesJS project JSON lives in Cloudflare R2. Rendered HTML is published to the BC
page body via the Content Pages API. Only metadata lives in Postgres. Monetized via BC Unified
Billing with 5 tiers: free, starter ($19), growth ($49), pro ($99), agency ($199).

## Repo Map

- `lib/auth.ts` — BigCommerce auth wrapper
- `lib/db.ts` — Prisma queries + BigCommerceAuthDbAdapter implementation
- `lib/r2.ts` — R2 client, presigned URLs, key constants
- `lib/marker.ts` — ap-editor marker parse/build + checksum
- `lib/sanitize.ts` — Per-tier HTML sanitizer
- `lib/services/billing/` — Billing logic and reconciliation
- `lib/services/plan-enforcer.ts` — Feature gating
- `lib/billing/catalog.ts` — Plan definitions
- `src/server/` — Hono server and API routes
- `src/client/` — React SPA + GrapesJS editor
- `prisma/schema.prisma` — Canvas Postgres schema
- `types/` — Shared TypeScript contracts

## Commands

- `pnpm dev`
- `pnpm lint`
- `pnpm test`
- `pnpm test:coverage`
- `pnpm typecheck`
- `pnpm build` — prisma generate + prisma migrate deploy + Vite client/server build (side-effectful)
- `pnpm build:hono` — Vite build without DB migration
- `pnpm migrate:deploy` — apply pending Prisma migrations without rebuilding the app
- `pnpm exec prisma generate`
- `pnpm exec prisma migrate dev`

## Comment Rules

<!-- IMPORTANT: Do not remove. Standing project rule. -->
- All code must be commented at a senior-developer level: JSDoc/TSDoc on every function, method,
  class, and module explaining what it does and why. Inside function bodies, comment any
  non-obvious invariants, workarounds, or subtle control flow. Comment intent and the why —
  not line-by-line mechanics.

## Conventions

- Route handlers live under `src/server/routes/`.
- Auth all server routes with `getSessionFromRequest(request)`.
- BigCommerce access tokens server-side only; encrypt before DB storage.
- Tenant isolation: all R2 keys prefixed with `stores/{storeHash}/`.
- Project JSON: presigned URLs only, never public CDN.
- Media images: public CDN path (not sensitive).
- Prisma client in `lib/generated/prisma`.
- Session cookie: `bc_app_session`

## Constraints

- Required env: `CLIENT_ID`, `CLIENT_SECRET`, `AUTH_CALLBACK`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`,
  `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`,
  `R2_PUBLIC_CDN_URL`
- Optional env: `API_URL`, `LOGIN_URL`, `PORT`, `BIGCOMMERCE_FRAME_ANCESTORS`,
  `BC_PLAN_ID_STARTER`, `BC_PLAN_ID_GROWTH`, `BC_PLAN_ID_PRO`, `BC_PLAN_ID_AGENCY`,
  `BC_APPLICATION_ID`, `BC_PARTNER_ACCOUNT_UUID`, `BC_ACCOUNT_API_TOKEN`,
  `BC_UNIFIED_BILLING_API_URL`, `ENFORCE_EMBED_CHECK`, `SENTRY_DSN`, `SENTRY_ENVIRONMENT`,
  `SENTRY_RELEASE`, `PLATFORM_API_URL`, `PLATFORM_API_TOKEN`
- `pnpm build` is side-effectful — runs DB migrations

## Validation

- Light: `pnpm lint`
- Logic: `pnpm test` and `pnpm lint`
- DB: `pnpm build` (intentional only)

## Task-Based Knowledge

| Task                          | Read                                                          |
| ----------------------------- | ------------------------------------------------------------- |
| Auth / install / session      | `../../knowledge/bigcommerce/auth-session.md`                |
| Embed security / iframe       | `../../knowledge/bigcommerce/embed-security.md`              |
| Env vars                      | `../../knowledge/bigcommerce/env-and-secrets.md`             |
| Billing / webhooks            | `../../knowledge/bigcommerce/billing-webhooks.md`            |
| BC Unified Billing API        | `../../knowledge/bigcommerce/unified-billing-api.md`         |
| BC content / pages API        | `../../knowledge/bigcommerce/content-api-patterns.md`        |
| Hono / Vite runtime           | `../../knowledge/decisions/0007-hono-vite-embedded-apps.md`  |
| Prisma / DB                   | `../../knowledge/platform/prisma-patterns.md`                |
| Testing                       | `../../knowledge/platform/testing-strategy.md`               |

## Memory Policy

- App-specific findings: update `docs/`
- Shared pattern changes: update `../../knowledge/` in the same task
- This file: only when stable repo-wide agent rules change
