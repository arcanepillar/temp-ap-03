# Arcane & Pillar CMS

Payload CMS 3.x app for Arcane & Pillar content. It powers the marketing website, shared app
dashboard copy, changelog entries, and R2-backed media.

## Local Development

```bash
cp .env.example .env
docker compose up -d postgres
pnpm dev
```

Open `http://localhost:3000/admin` to create the first admin user.

## Required Environment

```txt
DATABASE_URL
PAYLOAD_SECRET
NEXT_PUBLIC_SERVER_URL
```

For Cloudflare R2 media storage:

```txt
R2_BUCKET
R2_ENDPOINT
R2_ACCESS_KEY_ID
R2_SECRET_ACCESS_KEY
R2_REGION
R2_PUBLIC_URL
```

`PAYLOAD_DB_PUSH=true` is useful for local development. In production, leave it unset and run
Payload migrations.

## Content Surface

- Admin UI: `/admin`
- Payload REST API: `/api/[collection]`
- App dashboard aggregate API: `/app-content/[appSlug]`

Public collection reads only return published content. Writes require an authenticated admin user.

## Commands

```bash
pnpm dev
pnpm build
pnpm generate:types
pnpm generate:importmap
pnpm migrate:create
pnpm migrate
pnpm migrate:status
pnpm lint
pnpm test:int
pnpm test:e2e
```

## Deployment

The app is designed for Railway with Railway Postgres and Cloudflare R2. Set the Railway service
root to `apps/cms`, configure the environment variables above, and use `pnpm build` / `pnpm start`.
