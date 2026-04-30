# App Summary: CMS

- App name: `cms`
- Package name: `cms` (private)
- Location: `apps/cms/`
- Deployed: Railway
- Framework: Payload CMS 3.x on Next.js
- Status: active

## Purpose

Headless CMS powering the Arcane & Pillar marketing website and providing structured content
(blog posts, documentation, guides, product copy) to other apps via REST API. Also serves
as the media host backed by Cloudflare R2.

## Key Capabilities

- Payload 3.x collections: posts, pages, docs, guides, apps, app feature pages, app dashboard content, media
- REST API at `/api/[collection]` consumed by `@arcane/content-client`
- Cloudflare R2 via `@payloadcms/storage-s3` for media uploads
- PostgreSQL on Railway for content storage
- Admin panel at `/admin`
- E2E tests via Playwright; integration tests via Vitest

## Primary Consumers

- `apps/website` — reads all public content via `@arcane/content-client`
- `@arcane/content-client` — the typed SDK that wraps CMS REST endpoints

## Integration Points

| Integration         | How                                                          |
| ------------------- | ------------------------------------------------------------ |
| Website             | `@arcane/content-client` over HTTP (REST)                   |
| R2 media            | `@payloadcms/storage-s3` pointed at R2 bucket               |
| Railway             | Deployed as a Railway service with Postgres addon            |
| BC apps             | May serve app marketing copy; not embedded in BC             |

## Environment Variables

Key vars (see `apps/cms/.env.example` for full list):
- `DATABASE_URL` — Railway Postgres
- `PAYLOAD_SECRET` — Payload session encryption
- `R2_BUCKET`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` — R2 credentials
- `NEXT_PUBLIC_SERVER_URL` — public base URL for media and API

## Commands

```bash
pnpm dev:cms             # from repo root
cd apps/cms && pnpm dev  # from app dir
pnpm build               # next build
pnpm generate:types      # regenerate Payload types
pnpm test:int            # Vitest integration tests
pnpm test:e2e            # Playwright E2E tests
```

## Docs

App-specific product docs live in `apps/cms/docs/`.
