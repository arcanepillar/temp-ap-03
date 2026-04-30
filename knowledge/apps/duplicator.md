# App Summary: Duplicator (Page Duplicator)

- App name: `duplicator`
- Package name: `duplicator` (private, previously `page-duplicator`)
- Location: `apps/duplicator/`
- Deployed: Railway
- Framework: Next.js 16 App Router
- Status: active

## Purpose

Embedded BigCommerce admin app. Merchants duplicate pages, widgets, and layouts within their
store or across channels. Core workflow: select source → configure options → execute duplication
→ view history → restore or compare. Monetized via BigCommerce Unified Billing.

## Feature Areas

- Page duplication (single, multi-page, cross-channel)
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
- Embed gating via `proxy.ts` (not `middleware.ts`)
- Access tokens encrypted before storage

## Integration Points

| Integration              | How                                              |
| ------------------------ | ------------------------------------------------ |
| BigCommerce admin        | Embedded iframe via BC app framework             |
| BC Pages / Widgets API   | Server-side via BC REST API                     |
| BC Unified Billing       | GraphQL via `BC_UNIFIED_BILLING_API_URL`         |
| billing-server (dev)     | Points `BC_UNIFIED_BILLING_API_URL` at localhost |
| Railway                  | App + Postgres deployed as Railway services      |

## Environment Variables

Required: `CLIENT_ID`, `CLIENT_SECRET`, `AUTH_CALLBACK`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`, `DATABASE_URL`

Optional: `API_URL`, `LOGIN_URL`, `BIGCOMMERCE_FRAME_ANCESTORS`, `BC_PLAN_ID_STARTER`,
`BC_PLAN_ID_PRO`, `BC_PLAN_ID_PLUS`, `BC_APPLICATION_ID`, `BC_PARTNER_ACCOUNT_UUID`,
`BC_ACCOUNT_API_TOKEN`, `BC_UNIFIED_BILLING_API_URL`, `ENFORCE_EMBED_CHECK`

## Commands

```bash
cd apps/duplicator
npm run dev
npm run lint
npm run test
npm run test:coverage
npm run build        # runs prisma migrate deploy then next build
```

Note: `npm run build` is side-effectful (runs DB migrations). Use `npm run lint` for light validation.

## Docs

App-specific docs in `apps/duplicator/docs/`.
