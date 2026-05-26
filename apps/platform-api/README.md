# Platform API

Shared backend for Arcane & Pillar platform-level store, install, and subscription context.

## Stack

- Hono
- TypeScript
- Prisma via `@arcane/platform-db`
- Railway Postgres

## Local Setup

```bash
cp apps/platform-api/.env.example apps/platform-api/.env
pnpm install
pnpm dev:platform-api
```

The service defaults to `http://localhost:4020`.

## Required Environment

- `DATABASE_URL`
- `PLATFORM_API_TOKEN_HASHES`
- `TOKEN_ENCRYPTION_KEY`
- `CORS_ALLOWED_ORIGINS`

## Local Secrets

Generate `TOKEN_ENCRYPTION_KEY` with:

```bash
openssl rand -base64 32
```

Generate one app service token, then store only its SHA-256 hash in Platform API:

```bash
PLATFORM_API_TOKEN="$(openssl rand -base64 32)"
printf '%s' "$PLATFORM_API_TOKEN" | shasum -a 256 | awk '{print $1}'
```

Put the hash in `apps/platform-api/.env`:

```txt
PLATFORM_API_TOKEN_HASHES=<sha256-hash>
```

Put the original token value in each app's `.env.local` when Platform API integration is enabled:

```txt
PLATFORM_API_URL=http://localhost:4020
PLATFORM_API_TOKEN=<original-token>
```

Do not commit either value.

## Endpoints

- `GET /` — service metadata
- `GET /healthz` — health check
- `GET /stores/:storeHash` — fetch shared store identity
- `GET /stores/:storeHash/context?currentApp=<appSlug>` — fetch safe cross-app install, missing-app, subscription, and campaign eligibility context
- `GET /stores/:storeHash/subscription?app=<appSlug>` — fetch one app's subscription snapshot
- `PUT /installs/:appSlug/:storeHash` — upsert install/store identity
- `POST /installs/:appSlug/:storeHash/uninstall` — mark install uninstalled
- `PUT /subscriptions/:appSlug/:storeHash` — upsert subscription snapshot
- `POST /billing-events` — record billing event summary

Embedded apps should treat this service as optional. Their local database remains the runtime
source of truth; Platform API sync happens through app-local outbox events and may lag.

The context endpoint returns eligibility keys, installed apps, missing apps, and subscription
snapshots only. It does not return CMS copy or private operational app data. Embedded app backends
combine these eligibility keys with CMS `/app-content/:appSlug` content before returning banners or
promotions to their browser UI.

All non-health routes require:

```txt
Authorization: Bearer <PLATFORM_API_TOKEN>
```

Example install upsert:

```bash
curl -X PUT "http://localhost:4020/installs/duplicator/abc123" \
  -H "Authorization: Bearer $PLATFORM_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "status": "installed",
    "scopes": ["store_v2_content"],
    "storeName": "Example Store"
  }'
```
