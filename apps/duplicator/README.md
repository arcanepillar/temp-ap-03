# BigCommerce Page Duplicator

Embedded BigCommerce admin app for same-channel page, widget, layout, history, restore, compare,
and billing workflows. The current product shape deliberately rejects cross-channel duplication;
historical cross-channel notes remain only in deep-dive docs as deferred reference material.

## Stack

- Hono server, Vite React SPA, React 19, TypeScript
- Prisma 7 with app-specific PostgreSQL on Railway
- Tailwind CSS v4 with shared `@arcane/ui` primitives
- SWR for client data fetching
- `@dnd-kit` for editor/rearrange interactions
- BigCommerce Content and Widgets APIs through authenticated server routes
- BigCommerce Unified Billing for Starter, Pro, and Plus plans

## Setup

Install from the monorepo root:

```bash
pnpm install
```

Required environment variables:

| Variable | Purpose |
|---|---|
| `CLIENT_ID` | BigCommerce app client ID |
| `CLIENT_SECRET` | BigCommerce app client secret and signed-payload verifier |
| `AUTH_CALLBACK` | Full install callback URL, ending in `/api/auth` |
| `JWT_KEY` | 32+ character random secret for app session cookies |
| `TOKEN_ENCRYPTION_KEY` | 32-byte base64 AES key for encrypted store tokens |
| `DATABASE_URL` | App PostgreSQL connection string |

Billing variables are required for paid plan flows:

`BC_PLAN_ID_STARTER`, `BC_PLAN_ID_PRO`, `BC_PLAN_ID_PLUS`, `BC_APPLICATION_ID`,
`BC_PARTNER_ACCOUNT_UUID`, `BC_ACCOUNT_API_TOKEN`, and optionally `BC_UNIFIED_BILLING_API_URL`
for the local billing test server.

Optional operational variables:

- `API_URL`, `LOGIN_URL` — BigCommerce API/login overrides for testing
- `BIGCOMMERCE_FRAME_ANCESTORS` — CSP frame ancestors
- `ENFORCE_EMBED_CHECK=true` — require embedded iframe launch checks in the Hono HTML gate

## Commands

Run from `apps/duplicator`:

```bash
pnpm dev
pnpm lint
pnpm test
pnpm test:coverage
pnpm typecheck
pnpm exec prisma generate
pnpm build        # prisma generate + prisma migrate deploy + Vite client/server build
pnpm build:hono   # Vite client/server build without DB migration deploy
pnpm smoke:hono
```

`pnpm build` is side-effectful because it runs `prisma migrate deploy`; use lint, tests, and
typecheck for normal validation.

Root shortcuts:

```bash
pnpm dev:duplicator
pnpm build:duplicator
```

## BigCommerce App Setup

Configure these callback URLs in the BigCommerce Developer Portal:

| Callback | Path |
|---|---|
| Auth callback | `/api/auth` |
| Load callback | `/api/load` |
| Uninstall callback | `/api/uninstall` |
| Remove user callback | `/api/removeUser` |
| Billing webhook | `/api/billing/webhook` |

Required OAuth scopes:

| Scope | Used for |
|---|---|
| `store_v2_content` | Pages, widgets, layouts, placements, snapshots, restore |
| `store_v2_products_read_only` | Product/category/brand/blog entity selectors |

## Project Structure

```txt
src/client/features/duplicate/     Primary same-channel duplication flow
src/client/features/editor/        Widget editor
src/client/features/rearrange/     Same-channel rearrange/save workflow
src/client/features/multipage/     Multi-page duplication tools
src/client/features/compare/       Compare mode
src/client/features/layouts/       Layout import/export
src/client/features/history/       Duplication history
src/client/features/restore/       Restore points
src/server/routes/            BigCommerce, billing, layout, restore, history API routes
src/client/components/page-duplicator/ App-specific workflow UI
components/ui/                Re-export wrappers around shared @arcane/ui primitives
context/                      Session and shared app shell context wrappers
hooks/                        SWR hooks for plan, billing, channels, entities, history
lib/services/                 Duplication, BigCommerce, billing, entitlement services
prisma/                       App-specific schema and migrations
types/                        App API and UI contracts
```

## Architecture Notes

- `lib/auth.ts`, `lib/security.ts`, `lib/encryption.ts`, and common UI primitives are
  compatibility wrappers around shared workspace packages.
- BigCommerce access tokens stay server-side and are encrypted before persistence.
- Use the Hono HTML gate for embedded entry checks. API routes must still call
  `getSessionFromRequest(request)` and enforce authorization server-side.
- Plan and channel entitlement checks remain server-side; UI plan gates are affordances only.
- App-specific Prisma data stays in this app DB. Cross-app platform context remains future
  Platform API work.
