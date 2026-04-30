# App Summary: Widgets (Widget Templates)

- App name: `widgets`
- Package name: `widgets` (private)
- Location: `apps/widgets/`
- Deployed: Railway
- Framework: Next.js 16 App Router
- Status: active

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
- Embed gating via `proxy.ts`
- Access tokens encrypted before storage

## Integration Points

| Integration              | How                                              |
| ------------------------ | ------------------------------------------------ |
| BigCommerce admin        | Embedded iframe via BC app framework             |
| BC Widgets API           | Server-side, pushes template definitions into BC |
| BC Unified Billing       | GraphQL via `BC_UNIFIED_BILLING_API_URL`         |
| billing-server (dev)     | Points `BC_UNIFIED_BILLING_API_URL` at localhost |
| Railway                  | App + Postgres deployed as Railway services      |

## Environment Variables

Required: `CLIENT_ID`, `CLIENT_SECRET`, `AUTH_CALLBACK`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`, `DATABASE_URL`

Optional: `API_URL`, `LOGIN_URL`, `BIGCOMMERCE_FRAME_ANCESTORS`, `BC_PLAN_ID_STARTER`,
`BC_PLAN_ID_PRO`, `BC_PLAN_ID_PLUS`, `BC_APPLICATION_ID`, `BC_PARTNER_ACCOUNT_UUID`,
`BC_ACCOUNT_API_TOKEN`, `BC_UNIFIED_BILLING_API_URL`, `ENFORCE_EMBED_CHECK`, `ADMIN_STORE_HASH`

## Commands

```bash
cd apps/widgets
npm run dev
npm run lint
npm run test
npm run test:coverage
npm run build        # runs prisma migrate deploy then next build
```

Note: `npm run build` is side-effectful (runs DB migrations).

## Docs

App-specific docs in `apps/widgets/docs/`.
