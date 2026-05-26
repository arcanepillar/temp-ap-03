# Package: @arcane/platform-db

- Package name: `@arcane/platform-db`
- Location: `packages/platform-db/`
- Status: scaffolded — Prisma schema and generated client exist

## Purpose

Shared Prisma package for the Platform API database. It owns cross-app platform metadata only:
stores, app installs, subscription snapshots, channel snapshots, billing event summaries, trials,
promotions, banners, usage summaries, and audit events.

App-specific operational data stays in each app database.
Embedded apps must not import this package or connect to the Platform DB directly; they sync
through Platform API, and Platform DB availability must not block app runtime behavior.

Subscription snapshots store compact billing metadata such as app plan key, interval, price cents,
currency, selected channel IDs, entitlement JSON, catalog version, and reconciliation status.
Channel snapshots store BigCommerce channel metadata and last-seen timestamps for cross-app
context, not runtime enforcement.

## Commands

```bash
pnpm --filter @arcane/platform-db db:validate
pnpm db:platform-api:generate
pnpm db:platform-api:migrate
pnpm --filter @arcane/platform-db build
```

## Exports

- Generated Prisma `PrismaClient`
- Generated model types
- `createPlatformDbClient(connectionString)`

## Related

- `packages/platform-db/prisma/schema.prisma`
- `knowledge/decisions/0004-platform-api.md`
