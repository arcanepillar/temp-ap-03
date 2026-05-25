# BigCommerce Widget Templates

Embedded BigCommerce admin app for curated widget templates. Merchants browse templates, enable
them per channel, place them into Page Builder regions, and Plus-tier merchants can author custom
templates. Admin routes manage template definitions, schema builder data, and store deployment
versions.

## Stack

- Hono server, Vite React SPA, React 19, TypeScript
- Prisma 7 with app-specific PostgreSQL on Railway
- Tailwind CSS v4 with shared `@arcane/ui` primitives
- SWR for client data fetching
- BigCommerce Widgets API and Content API through authenticated server routes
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
- `ADMIN_STORE_HASH` — required for `/admin` and `/api/admin/**`

## Commands

Run from `apps/widgets`:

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
pnpm dev:widgets
pnpm build:widgets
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
| `store_v2_content` | Widget templates, placements, pages, and regions |
| `store_v2_products_read_only` | Product/category/brand/blog entity selectors |

## Project Structure

```txt
src/client/features/widgets/       Merchant template browser and custom template editor
src/client/features/placements/    Placement creation, copy, delete, and reorder flows
src/client/admin/                    Admin template UI, guarded by ADMIN_STORE_HASH
src/server/routes/            BigCommerce, billing, admin, placement, and template API routes
src/client/components/shared/        App-specific channel selector, plan badge, plan gate
components/ui/                Re-export wrappers around shared @arcane/ui primitives
context/                      Session and shared app shell context wrappers
hooks/                        SWR hooks for plan, billing, channels, templates, placements
lib/services/                 Widget, placement, billing, and BigCommerce service logic
prisma/                       App-specific schema and migrations
types/                        App API and UI contracts
```

## Architecture Notes

- `lib/auth.ts`, `lib/security.ts`, `lib/encryption.ts`, and common UI primitives are
  compatibility wrappers around shared workspace packages.
- BigCommerce access tokens stay server-side and are encrypted before persistence.
- Storefront runtime should not depend on Arcane & Pillar infrastructure; templates and placements
  are pushed into BigCommerce during merchant/admin workflows.
- Use the Hono HTML gate for embedded entry checks. API routes must still call
  `getSessionFromRequest(request)` or `getAdminSessionFromRequest(request)` and enforce
  authorization server-side.
- App-specific Prisma data stays in this app DB. Cross-app platform context remains future
  Platform API work.
