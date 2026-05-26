# App Summary: Duplicator (Page Duplicator)

- App name: `duplicator`
- Package name: `@arcane/duplicator` (private, previously `page-duplicator`)
- Location: `apps/duplicator/`
- Deployed: Railway
- Framework: Hono on Node.js + Vite React SPA
- Status: active — Hono runtime cut over; manual embedded BigCommerce smoke still pending
- Hono/Vite migration state (2026-05-16): default `dev`, `build`, and `start` scripts now run the
  Hono/Vite runtime. The Hono server has native lifecycle, billing, plan, platform context, and common
  BigCommerce content route groups, plus native history, restore, layout import/export, main
  duplicate execution, and internal cron/outbox routes. Legacy App Router API files, Next config,
  Next proxy, Next instrumentation, and Next runtime dependencies have been removed from this app.
  The Vite SPA entrypoint routes to the existing Duplicator React screens for the documented UI
  paths. `build` still runs Prisma generate/migrate before the Vite client/server build.

## Purpose

Embedded BigCommerce admin app. Merchants duplicate pages, widgets, and layouts within the
selected channel. Core workflow: select source → configure options → execute duplication → view
history → restore or compare. Cross-channel duplication is currently rejected server-side and kept
only as deferred historical documentation. Monetized via BigCommerce Unified Billing.

## Feature Areas

- Page duplication (single and multi-page, same-channel only)
- Widget editor and rearrangement
- Layout duplication
- Snapshot history and restore
- Compare mode
- Billing (Starter / Pro / Plus plans via BC Unified Billing)

## Data Model

- PostgreSQL on Railway (app-specific DB)
- Prisma schema in `prisma/schema.prisma`
- Prisma client output in `lib/generated/prisma`

## Auth & Security

- BC OAuth install/load/uninstall flows in `lib/auth.ts`
- Session cookie: `bc_app_session`
- Embed gating via Hono HTML-entry middleware
- Access tokens encrypted before storage
- Install/load/uninstall lifecycle syncs to Platform API when `PLATFORM_API_URL` and
  `PLATFORM_API_TOKEN` are set; failures are non-fatal.

## Integration Points

| Integration              | How                                              |
| ------------------------ | ------------------------------------------------ |
| BigCommerce admin        | Embedded iframe via BC app framework             |
| BC Pages / Widgets API   | Server-side via BC REST API                     |
| BC Unified Billing       | GraphQL via `BC_UNIFIED_BILLING_API_URL`         |
| Platform API             | Server-side lifecycle sync via `@arcane/platform-client` |
| billing-server (dev)     | Points `BC_UNIFIED_BILLING_API_URL` at localhost |
| Railway                  | App + Postgres deployed as Railway services      |

## Environment Variables

Required: `CLIENT_ID`, `CLIENT_SECRET`, `AUTH_CALLBACK`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`, `DATABASE_URL`

Optional: `API_URL`, `LOGIN_URL`, `BIGCOMMERCE_FRAME_ANCESTORS`, `BC_PLAN_ID_STARTER`,
`BC_PLAN_ID_PRO`, `BC_PLAN_ID_PLUS`, `BC_APPLICATION_ID`, `BC_PARTNER_ACCOUNT_UUID`,
`BC_ACCOUNT_API_TOKEN`, `BC_UNIFIED_BILLING_API_URL`, `ENFORCE_EMBED_CHECK`,
`PLATFORM_API_URL`, `PLATFORM_API_TOKEN`

## Commands

```bash
cd apps/duplicator
pnpm dev
pnpm lint
pnpm test
pnpm test:coverage
pnpm typecheck
pnpm build        # runs prisma migrate deploy then Vite client/server build
pnpm dev:hono     # alias for the Hono/Vite dev server
pnpm build:hono   # Vite client/server build without Prisma migration deploy
pnpm start:hono   # alias for the compiled Hono server
pnpm smoke:hono   # starts compiled Hono server, runs local smoke checks, then stops it
pnpm preflight:hono # validates embedded Hono smoke env/tunnel prerequisites
```

Note: `pnpm build` is side-effectful (runs DB migrations). Use `pnpm lint` for light validation.

## Docs

App-specific docs in `apps/duplicator/docs/`.
