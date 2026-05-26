# BigCommerce Widget Creator

Embedded BigCommerce admin app for merchant-created custom widget templates. Merchants create,
edit, publish, place, and manage their own widgets. BigCommerce stores the current widget body;
this app stores metadata, UUIDs, billing/channel state, and plan-retained version snapshots.

## Stack

- Hono server, Vite React SPA, React 19, TypeScript
- Prisma 7 with app-specific PostgreSQL
- Tailwind CSS v4 with shared `@arcane/ui` primitives
- BigCommerce Widgets API and Content API through authenticated server routes
- BigCommerce Unified Billing for Starter, Pro, and Plus plans

## Pricing Defaults

| Tier | Price | Extra channels | Published widgets | History | Import/export |
| --- | ---: | ---: | ---: | --- | --- |
| Free | $0 | none | 1 | none | no |
| Starter | $12/mo | +$6/mo each | 5 | last 3 versions | no |
| Pro | $29/mo | +$14.50/mo each | 25 | last 25 versions | yes |
| Plus | $69/mo | +$34.50/mo each | 100 | last 100 versions | yes |

## Commands

Run from `apps/widget-creator`:

```bash
pnpm dev
pnpm lint
pnpm test
pnpm typecheck
pnpm build:hono
pnpm smoke:hono
```

`pnpm build` is side-effectful because it runs `prisma migrate deploy`.

Root shortcuts:

```bash
pnpm dev:widget-creator
pnpm build:widget-creator
```

## Required Environment

`CLIENT_ID`, `CLIENT_SECRET`, `AUTH_CALLBACK`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`, `DATABASE_URL`

Billing:

`BC_PLAN_ID_STARTER`, `BC_PLAN_ID_PRO`, `BC_PLAN_ID_PLUS`, `BC_APPLICATION_ID`,
`BC_PARTNER_ACCOUNT_UUID`, `BC_ACCOUNT_API_TOKEN`

Optional:

`API_URL`, `LOGIN_URL`, `BIGCOMMERCE_FRAME_ANCESTORS`, `BC_UNIFIED_BILLING_API_URL`,
`ENFORCE_EMBED_CHECK`, `PLATFORM_API_URL`, `PLATFORM_API_TOKEN`
