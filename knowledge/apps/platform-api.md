# App Summary: Platform API

- App name: `platform-api`
- Package name: `@arcane/platform-api` (private)
- Location: `apps/platform-api/`
- Deployed: Railway (planned)
- Framework: Hono on Node.js
- Status: scaffolded — core persistence endpoints implemented

## Purpose

Shared backend gateway for platform-level BigCommerce store identity, app install records,
subscription snapshots, billing event summaries, and future cross-app eligibility logic.
It also stores compact channel snapshots and entitlement summaries pushed by app-local outboxes.

The Platform API is the only approved gateway to the shared Platform DB.

## Current Surface

- `GET /healthz`
- Service-token middleware for protected routes
- `GET /stores/:storeHash`
- `GET /stores/:storeHash/subscription?app=<appSlug>`
- `PUT /installs/:appSlug/:storeHash`
- `POST /installs/:appSlug/:storeHash/uninstall`
- `PUT /subscriptions/:appSlug/:storeHash`
- `PUT /channels/:appSlug/:storeHash`
- `POST /billing-events`

Subscription snapshots can include app plan key, billing interval, price in cents, currency,
catalog version, selected channel IDs, entitlement JSON, and reconciliation status. Channel
snapshots include BigCommerce channel metadata and last-seen timestamps.

## Local Commands

```bash
pnpm dev:platform-api
pnpm build:platform-api
pnpm --filter @arcane/platform-api test
pnpm --filter @arcane/platform-api typecheck
```

## Required Env

- `DATABASE_URL`
- `PLATFORM_API_TOKEN_HASHES`
- `TOKEN_ENCRYPTION_KEY`
- `CORS_ALLOWED_ORIGINS`

## Related

- `knowledge/decisions/0004-platform-api.md`
- `knowledge/packages/platform-db.md`
- `packages/platform-db/prisma/schema.prisma`
