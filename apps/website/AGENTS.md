<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your
training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code.
Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Website — Agent Operating Notes

> You are in `apps/website/`. Knowledge is at `../../knowledge/`.

## Read First (in order)

1. `../../knowledge/architecture.md` — full platform architecture
2. `../../knowledge/working-rules.md` — non-negotiable rules
3. Task-filtered domain docs (see table below — read only what applies)
4. App docs in `docs/`

## App Summary

Arcane & Pillar marketing website on Cloudflare Workers via OpenNext. Next.js 16 App Router.
Content-only — no database. All content fetched from CMS via `@arcane/content-client`. Uses
`@arcane/ui` for shared components.

## Repo Map

- `app/` — Next.js 16 App Router pages and layouts
- `public/` — static assets

## Commands

- `pnpm dev` (from `apps/website/`)
- `pnpm build`
- `pnpm preview`
- `pnpm deploy`
- `pnpm lint`
- `pnpm typecheck`

## Comment Rules

<!-- IMPORTANT: Do not remove. Standing project rule. -->
- All code must be commented at a senior-developer level: JSDoc/TSDoc on every function, method,
  class, and module explaining what it does and why. Inside function bodies, comment any
  non-obvious invariants, workarounds, or subtle control flow. Comment intent and the why —
  not line-by-line mechanics.

## Constraints

- No database — content-only app
- No BigCommerce API calls
- Must be Cloudflare Workers/OpenNext compatible
- Fetch all content via `@arcane/content-client` only
- Environment: `NEXT_PUBLIC_CMS_URL`, optional `NEXT_PUBLIC_SITE_URL`

## Task-Based Knowledge

| Task                       | Read                                                     |
| -------------------------- | -------------------------------------------------------- |
| Next.js App Router         | `../../knowledge/platform/nextjs-patterns.md`            |
| CMS integration            | `../../knowledge/apps/cms.md`                            |
| Content client package     | `../../knowledge/packages/content-client.md`             |
| Cloudflare Workers deploy  | `../../knowledge/infra/cloudflare.md`                    |
| Caching strategy           | `../../knowledge/infra/caching.md`                    |
| UI package                 | `../../knowledge/packages/ui.md`                         |

## Memory Policy

- App-specific durable findings: update `docs/`
- Shared pattern changes: update `../../knowledge/` in the same task
- This file: only when stable repo-wide agent rules change
