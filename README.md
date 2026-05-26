# Arcane & Pillar — Monorepo

pnpm monorepo containing BigCommerce embedded apps, a marketing website, and a headless CMS.

## Workspace layout

```
apps/
  cms/              Payload CMS (Railway) — content source for website and apps
  website/          Next.js marketing site (Cloudflare Pages)
  duplicator/       BigCommerce embedded app — page/widget duplication (Railway)
  widgets/          BigCommerce embedded app — widget template library (Railway)
  billing-server/   Local test server mimicking BigCommerce Unified Billing
packages/
  bigcommerce-auth/ @arcane/bigcommerce-auth — BC OAuth, session, JWT helpers
  bigcommerce-billing/ @arcane/bigcommerce-billing — Unified Billing GraphQL client
  embed/            @arcane/embed — iframe proxy, cookie helpers, trusted-origin checks
  app-shell/        @arcane/app-shell — shared channel/plan React provider
  content-client/   @arcane/content-client — typed SDK for CMS REST API
  ui/               @arcane/ui — shared React component library
knowledge/          Internal developer/AI memory — not user-facing
content/            Public-facing product content (docs, changelogs, guides)
```

## Prerequisites

- Node.js >= 20
- pnpm >= 10 (`npm install -g pnpm`)

## Install

```bash
pnpm install
```

## Development

```bash
pnpm dev:website          # Next.js marketing site  (http://localhost:3000)
pnpm dev:cms              # Payload CMS             (http://localhost:3001)
pnpm --filter @arcane/duplicator dev   # Page Duplicator app
pnpm --filter @arcane/widgets dev      # Widget Templates app
```

### Billing server (local Unified Billing mock)

The billing server mimics the BigCommerce Unified Billing GraphQL API for local development of
`duplicator` and `widgets`. It is never deployed to production.

```bash
pnpm dev:billing-server   # starts on http://localhost:4010
```

To wire a BC app against it, add to the app's `.env`:

```
BC_UNIFIED_BILLING_API_URL=http://localhost:4010
```

The shared billing client normalizes this origin to `/accounts/{partnerAccountUuid}/graphql`.

Open `http://localhost:4010/admin` to approve/abandon checkouts and inspect subscriptions.

See [`apps/billing-server/docs/usage.md`](apps/billing-server/docs/usage.md) for lifecycle
simulation details (trial expiry, renewal, cancellation).

## Validation

```bash
pnpm typecheck            # typecheck all packages and apps
pnpm lint                 # lint all packages and apps
pnpm build                # build all apps
```

## Documentation

- [`CLAUDE.md`](CLAUDE.md) — repo structure, conventions, task-based knowledge map
- [`knowledge/architecture.md`](knowledge/architecture.md) — full platform architecture
- [`knowledge/working-rules.md`](knowledge/working-rules.md) — non-negotiable rules
- Each app has its own `CLAUDE.md` and `docs/` folder
