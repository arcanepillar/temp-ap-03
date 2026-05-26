# Website — Claude Instructions

> You are working in `apps/website/`. Knowledge files are at `../../knowledge/`.
> Always read the repo root `CLAUDE.md` first if you have not done so this session.

## App Summary

Arcane & Pillar marketing website. Deployed to Cloudflare Workers through OpenNext. Pulls content
from the CMS (`apps/cms/`) via `@arcane/content-client`. No database — content-only. Hosts product
marketing pages, blog, documentation, and guides for all BigCommerce apps.

## Repo Map

- `app/` — Next.js 16 App Router pages
- `app/layout.tsx`, `app/page.tsx`, `app/globals.css` — root layout and home page
- `public/` — static assets

## Commands

```bash
pnpm dev:website              # from repo root
cd apps/website && pnpm dev   # from app dir
pnpm build
pnpm preview
pnpm deploy
pnpm lint
pnpm typecheck
```

## Comment Rules

<!-- IMPORTANT: Do not remove. Standing project rule. -->
- All code must be commented at a senior-developer level: JSDoc/TSDoc on every function, method,
  class, and module explaining what it does and why. Inside function bodies, comment any
  non-obvious invariants, workarounds, or subtle control flow. Comment intent and the why —
  not line-by-line mechanics.

## Conventions

- Next.js 16 App Router. Read `node_modules/next/dist/docs/` before framework changes.
- Fetch all content via `@arcane/content-client` — never hand-roll CMS API calls.
- No database access — this app is content-only.
- Use `@arcane/ui` for shared design-system components.
- Deployed to Cloudflare Workers/OpenNext — keep runtime behavior compatible with workerd.
- No BigCommerce API calls — website only links to app install pages.

## Dependencies

- `@arcane/content-client` (`packages/content-client/`) — typed CMS SDK
- `@arcane/ui` (`packages/ui/`) — shared component library

## Environment Variables

- `NEXT_PUBLIC_CMS_URL` — base URL of the CMS (required for content fetching)
- `NEXT_PUBLIC_SITE_URL` — public website URL for metadata and sitemap (optional locally)

## Task-Based Knowledge (load only what applies)

| Task                       | Read                                                     |
| -------------------------- | -------------------------------------------------------- |
| Next.js App Router         | `../../knowledge/platform/nextjs-patterns.md`            |
| CMS integration            | `../../knowledge/apps/cms.md`                            |
| Content client package     | `../../knowledge/packages/content-client.md`             |
| Cloudflare Workers deploy  | `../../knowledge/infra/cloudflare.md`                    |
| Caching strategy           | `../../knowledge/infra/caching.md`                    |
| UI package                 | `../../knowledge/packages/ui.md`                         |

## App Docs

- `docs/monorepo-integration.md` — monorepo integration todos

## Memory Policy

- App-specific durable findings: update `docs/`
- Shared pattern changes: update `../../knowledge/` in the same task
- This file: only when stable repo-wide rules change
