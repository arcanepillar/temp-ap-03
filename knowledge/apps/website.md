# App Summary: Website

- App name: `website`
- Package name: `website` (private)
- Location: `apps/website/`
- Deployed: Cloudflare Pages
- Framework: Next.js 16 App Router
- Status: active

## Purpose

The Arcane & Pillar marketing website. Pulls content from the CMS via `@arcane/content-client`.
Hosts product marketing pages, blog, documentation, and guides for all BigCommerce apps.

## Key Capabilities

- Static + ISR pages generated from CMS content
- Blog, documentation, and guides sections driven by CMS collections
- Shared UI via `@arcane/ui` component library
- Deployed to Cloudflare Pages (edge, global)
- No database — content is fetched from CMS at build/request time

## Integration Points

| Integration         | How                                                          |
| ------------------- | ------------------------------------------------------------ |
| CMS                 | `@arcane/content-client` SDK over HTTP                      |
| Cloudflare Pages    | CI/CD deploy via Cloudflare Pages project                   |
| @arcane/ui          | Shared React component library (workspace package)          |
| BigCommerce         | No direct BC API calls — only links to app install pages    |

## Environment Variables

- `NEXT_PUBLIC_CMS_URL` — base URL of the CMS instance (Railway)
- Any additional public vars for analytics, etc.

## Commands

```bash
pnpm dev:website              # from repo root
cd apps/website && pnpm dev   # from app dir
pnpm build                    # next build
pnpm lint
pnpm typecheck
```

## Docs

App-specific docs live in `apps/website/docs/`.
