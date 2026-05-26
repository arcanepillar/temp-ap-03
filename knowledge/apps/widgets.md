# App Summary: Widgets (Widget Templates)

- App name: `widgets`
- Package name: `@arcane/widgets` (private)
- Location: `apps/widgets/`
- Deployed: Railway
- Framework: Hono on Node.js + Vite React SPA
- Status: active — Hono runtime cut over; manual embedded BigCommerce smoke still pending
- Hono/Vite migration state (2026-05-16): default `dev`, `build`, and `start` scripts now run the
  Hono/Vite runtime. The Hono server has native lifecycle, billing, plan, platform context, and common
  BigCommerce content route groups, plus native template, merchant-template, and placement routes.
  Admin template/config routes and internal cron/outbox routes are also native. Legacy App Router
  API files, Next config, Next proxy, Next instrumentation, and Next runtime dependencies have been
  removed from this app. The Vite SPA entrypoint routes to the existing Widgets React screens,
  including dynamic merchant/admin editor paths and the client admin access screen. `build` still
  runs Prisma generate/migrate before the Vite client/server build.

## Purpose

Embedded BigCommerce admin app. Admin curates a library of widget templates; merchants browse,
enable, and place those templates into page regions. Plus-tier merchants can create custom
templates. Billing via BigCommerce Unified Billing.

## Feature Areas

- Admin panel: widget template CRUD, schema builder, version tracking (guarded by `ADMIN_STORE_HASH`)
- Merchant UI: template browser, enable/disable per channel
- Placement manager: drag-drop reorder of enabled templates in page regions
- Custom templates (Plus tier)
- Billing (Starter / Pro / Plus plans)

## Data Model

- PostgreSQL on Railway (app-specific DB)
- Prisma schema in `prisma/schema.prisma`
- Prisma client output in `lib/generated/prisma`

## Auth & Security

- BC OAuth install/load/uninstall flows in `lib/auth.ts`
- Admin routes additionally gated by `lib/admin-auth.ts` (`ADMIN_STORE_HASH` env var)
- Session cookie: `bc_app_session`
- Embed gating via Hono HTML-entry middleware
- Access tokens encrypted before storage
- Install/load/uninstall lifecycle syncs to Platform API when `PLATFORM_API_URL` and
  `PLATFORM_API_TOKEN` are set; failures are non-fatal.

## Integration Points

| Integration              | How                                              |
| ------------------------ | ------------------------------------------------ |
| BigCommerce admin        | Embedded iframe via BC app framework             |
| BC Widgets API           | Server-side, pushes template definitions into BC |
| BC Unified Billing       | GraphQL via `BC_UNIFIED_BILLING_API_URL`         |
| Platform API             | Server-side lifecycle sync via `@arcane/platform-client` |
| billing-server (dev)     | Points `BC_UNIFIED_BILLING_API_URL` at localhost |
| Railway                  | App + Postgres deployed as Railway services      |

## Environment Variables

Required: `CLIENT_ID`, `CLIENT_SECRET`, `AUTH_CALLBACK`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`, `DATABASE_URL`

Optional: `API_URL`, `LOGIN_URL`, `BIGCOMMERCE_FRAME_ANCESTORS`, `BC_PLAN_ID_STARTER`,
`BC_PLAN_ID_PRO`, `BC_PLAN_ID_PLUS`, `BC_APPLICATION_ID`, `BC_PARTNER_ACCOUNT_UUID`,
`BC_ACCOUNT_API_TOKEN`, `BC_UNIFIED_BILLING_API_URL`, `ENFORCE_EMBED_CHECK`, `ADMIN_STORE_HASH`,
`PLATFORM_API_URL`, `PLATFORM_API_TOKEN`

## Commands

```bash
cd apps/widgets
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

Note: `pnpm build` is side-effectful (runs DB migrations).

## Docs

App-specific docs in `apps/widgets/docs/`.
