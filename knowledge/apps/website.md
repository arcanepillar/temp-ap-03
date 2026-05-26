# App Summary: Website

- App name: `website`
- Package name: `website` (private)
- Location: `apps/website/`
- Deployed: Cloudflare Workers via OpenNext
- Framework: Next.js 16 App Router
- Status: active

## Purpose

The Arcane & Pillar marketing website. Pulls content from the CMS via `@arcane/content-client`.
Hosts product marketing pages, blog, documentation, and guides for all BigCommerce apps.

## Key Capabilities

- Static + ISR pages generated from CMS content
- Blog, documentation, and guides sections driven by CMS collections
- Generic CMS marketing pages and app feature pages driven by CMS collections
- Shared UI via `@arcane/ui` component library
- Deployed to Cloudflare Workers through `@opennextjs/cloudflare`
- No database — content is fetched from CMS at build/request time

## Integration Points

| Integration        | How                                                      |
| ------------------ | -------------------------------------------------------- |
| CMS                | `@arcane/content-client` SDK over HTTP                   |
| Cloudflare Workers | OpenNext adapter, Wrangler, Workers assets, R2 ISR cache |
| @arcane/ui         | Shared React component library (workspace package)       |
| BigCommerce        | No direct BC API calls — only links to app install pages |

## Environment Variables

- `NEXT_PUBLIC_CMS_URL` — base URL of the CMS instance (Railway)
- `NEXT_PUBLIC_SITE_URL` — public site URL for metadata, sitemap, and robots; defaults to `https://arcanepillar.com`
- Any additional public vars for analytics, etc.

## Commands

```bash
pnpm dev:website              # from repo root
cd apps/website && pnpm dev   # from app dir
pnpm build                    # next build
pnpm lint
pnpm typecheck
pnpm preview                  # OpenNext build + Wrangler preview
pnpm deploy                   # OpenNext build + Cloudflare deploy
```

## Docs

App-specific docs live in `apps/website/docs/`.
