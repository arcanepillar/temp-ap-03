# Arcane & Pillar — Monorepo Architecture

## Overview

Single GitHub monorepo deploying two independent apps (website + CMS) plus shared packages. The two apps can be developed, tested, and deployed independently but share code through workspace packages.

```
arcane-and-pillar/
├── apps/
│   ├── website/          # Next.js — Cloudflare Pages
│   └── cms/              # Payload CMS — Railway
├── packages/
│   ├── ui/               # @arcane/ui — shared React components
│   ├── content-client/   # @arcane/content-client — CMS API client
│   └── types/            # @arcane/types — shared TypeScript types
├── content/
│   ├── docs/
│   ├── guides/
│   └── changelog/
├── knowledge/            # Internal dev documentation (this folder)
└── pnpm-workspace.yaml
```

## Package Manager

pnpm workspaces (`pnpm@10.33.2`). Workspace config in `/pnpm-workspace.yaml`:

```yaml
packages:
  - "apps/*"
  - "packages/*"
```

## Apps

### apps/website

- **Framework:** Next.js 16 (App Router)
- **Runtime:** Cloudflare Pages (edge/Node.js hybrid)
- **Language:** TypeScript + Tailwind CSS v4
- **Workspace deps:** `@arcane/ui`, `@arcane/content-client`
- **Entry:** `app/` directory (App Router)
- **Deploy:** `pnpm deploy:website` → Cloudflare Pages

### apps/cms

- **Framework:** Payload CMS 3.x on Next.js 16
- **Runtime:** Railway (Node.js, Docker-compatible)
- **Database:** PostgreSQL via `@payloadcms/db-postgres`
- **Media storage:** Cloudflare R2 (S3-compatible adapter)
- **Language:** TypeScript + Tailwind CSS v4
- **Workspace deps:** `@arcane/content-client`
- **Deploy:** `pnpm deploy:cms` → Railway

#### CMS Collections

| Collection | Description |
|------------|-------------|
| Pages | Generic website pages |
| Posts | Blog / news posts |
| Media | Images and files (stored in R2) |
| Categories | Nested categories for posts |
| Users | CMS admin users |

#### CMS Globals

- `Header` — site header navigation config
- `Footer` — site footer config

#### CMS Plugins

- `@payloadcms/plugin-redirects` — manage URL redirects
- `@payloadcms/plugin-nested-docs` — hierarchical category URLs
- `@payloadcms/plugin-seo` — meta title/description fields
- `@payloadcms/plugin-form-builder` — embeddable forms
- `@payloadcms/plugin-search` — full-text search over posts

#### Public API Endpoint

`GET /app-content/:appSlug` — returns structured content for a given app (banners, announcements, FAQs, promotions, support links, onboarding steps, feature flags, changelog). Consumed by the `@arcane/content-client` package.

## Shared Packages

### @arcane/ui (`packages/ui`)

Shared React component library. Entry: `src/index.ts`. Currently contains a `Button` component. Consumed by `apps/website`.

### @arcane/content-client (`packages/content-client`)

Typed async client for the CMS `/app-content` endpoint.

```ts
import { getAppContent } from '@arcane/content-client'

const data = await getAppContent('my-app', {
  baseUrl: process.env.CMS_URL,
  token: process.env.CMS_API_TOKEN, // optional
  timeoutMs: 5000,
  fallback: null,
})
```

Returns `AppContentResponse` (typed in the package itself; also mirrored in `@arcane/types`).

### @arcane/types (`packages/types`)

Shared TypeScript type definitions used by both apps and packages.

## Root Scripts

| Script | Action |
|--------|--------|
| `pnpm dev:website` | Start website dev server |
| `pnpm dev:cms` | Start CMS dev server |
| `pnpm build` | Build all apps recursively |
| `pnpm build:website` | Build website only |
| `pnpm build:cms` | Build CMS only |
| `pnpm deploy:website` | Deploy website to Cloudflare Pages |
| `pnpm deploy:cms` | Deploy CMS to Railway |
| `pnpm lint` | Lint all packages |
| `pnpm typecheck` | Type-check all packages |

## Data Flow

```
Apps (iOS, Android, web apps)
        │
        ▼
  CMS /app-content/:slug
  (Payload REST API on Railway)
        │
        ▼
  @arcane/content-client
        │
        ▼
  apps/website (Next.js on Cloudflare Pages)
```

The website fetches content from the CMS at build time (SSG) or on-demand via the content client. Apps query the CMS directly using the same endpoint.

## Environment Variables

### apps/cms

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` | PostgreSQL connection string |
| `PAYLOAD_SECRET` | JWT encryption secret |
| `NEXT_PUBLIC_SERVER_URL` | Public CMS URL (no trailing slash) |
| `CRON_SECRET` | Auth secret for scheduled jobs |
| `PREVIEW_SECRET` | Draft preview authentication |
| `S3_*` / `R2_*` | Cloudflare R2 media storage credentials |

### apps/website

| Variable | Purpose |
|----------|---------|
| `NEXT_PUBLIC_CMS_URL` | CMS base URL for content-client calls |
| `CMS_API_TOKEN` | Optional bearer token for protected endpoints |
