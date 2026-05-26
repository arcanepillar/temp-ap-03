# Widget Creator — Claude Instructions

> You are working in `apps/widget-creator/`. Knowledge files are at `../../knowledge/`.

Widget Creator is a Hono + Vite React BigCommerce embedded app for merchant-created custom
widgets. Merchants create templates in the editor, publish to BigCommerce, place widgets in page
regions, and use plan-gated history/rollback/import/export features.

BigCommerce is the source of truth for the current widget body. The app database stores ownership,
UUIDs, metadata, billing/channel state, and retained version snapshots.

## Comment Rules

<!-- IMPORTANT: Do not remove. Standing project rule. -->
- All code must be commented at a senior-developer level: JSDoc/TSDoc on every function, method,
  class, and module explaining what it does and why. Inside function bodies, comment any
  non-obvious invariants, workarounds, or subtle control flow. Comment intent and the why —
  not line-by-line mechanics.

## Commands

```bash
pnpm dev
pnpm lint
pnpm test
pnpm test:coverage
pnpm typecheck
pnpm build        # prisma generate + prisma migrate deploy + Vite client/server build
pnpm build:hono   # Vite client/server build without DB migration deploy
pnpm smoke:hono
pnpm exec prisma generate
```

## Validation

- Light changes: `pnpm lint`
- Runtime/schema changes: `pnpm typecheck` and `pnpm build:hono`
- Business logic: `pnpm test`
- DB deploy validation: `pnpm build` only when migration deploy is intentional

## Required Knowledge

- Auth/session: `../../knowledge/bigcommerce/auth-session.md`
- Widget API: `../../knowledge/bigcommerce/widgets-api.md`
- Billing: `../../knowledge/bigcommerce/billing-webhooks.md`
- Runtime: `../../knowledge/decisions/0007-hono-vite-embedded-apps.md`
