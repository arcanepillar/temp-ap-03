# CMS — Claude Instructions

> You are working in `apps/cms/`. Knowledge files are at `../../knowledge/`.
> Always read the repo root `CLAUDE.md` first if you have not done so this session.

## App Summary

Payload CMS 3.x (on Next.js) powering the Arcane & Pillar website and providing structured
content via REST API. Media hosted on Cloudflare R2. Deployed to Railway.

## Repo Map

- `src/` — Payload collections, fields, globals, hooks, and access control
- `src/collections/` — content type definitions (Posts, Pages, Docs, Guides, Media, etc.)
- `src/payload.config.ts` — Payload configuration (DB, storage, collections)
- `tests/` — Vitest integration tests
- `playwright.config.ts`, `tests/` — Playwright E2E tests
- `docs/` — CMS-specific docs

## Commands

```bash
pnpm dev:cms                  # from repo root
cd apps/cms && pnpm dev       # from app dir (uses cross-env + NODE_OPTIONS)
pnpm devsafe                  # clears .next then dev (use when imports drift)
pnpm build
pnpm generate:types           # regenerate Payload TypeScript types
pnpm generate:importmap       # regenerate Payload import map
pnpm lint
pnpm test:int                 # Vitest integration tests
pnpm test:e2e                 # Playwright E2E tests
pnpm payload [command]        # Payload CLI
```

## Comment Rules

<!-- IMPORTANT: Do not remove. Standing project rule. -->
- All code must be commented at a senior-developer level: JSDoc/TSDoc on every function, method,
  class, and module explaining what it does and why. Inside function bodies, comment any
  non-obvious invariants, workarounds, or subtle control flow. Comment intent and the why —
  not line-by-line mechanics.

## Conventions

- Payload 3.x patterns apply — read Payload docs before changing collection shape.
- Media uploads go through `@payloadcms/storage-s3` pointing at Cloudflare R2.
- The REST API at `/api/[collection]` is consumed by `@arcane/content-client`.
- Keep access control rules in collection `access` fields — not in route handlers.
- Admin panel lives at `/admin`.

## Required Env

`DATABASE_URL`, `PAYLOAD_SECRET`, `NEXT_PUBLIC_SERVER_URL`

For R2 media:
`R2_BUCKET`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_REGION`

## Task-Based Knowledge (load only what applies)

| Task                       | Read                                                     |
| -------------------------- | -------------------------------------------------------- |
| Railway deploy             | `../../knowledge/infra/railway.md`                       |
| R2 / media storage         | `../../knowledge/infra/cloudflare.md`                    |
| Caching                    | `../../knowledge/infra/caching.md`                    |
| Content client consumer    | `../../knowledge/packages/content-client.md`             |

## App Docs

- `docs/collections.md` — collection definitions and field reference
- `docs/api-surface.md` — REST API endpoints and query patterns
- `docs/monorepo-integration.md` — monorepo integration todos

## Memory Policy

- App-specific durable findings: update `docs/`
- Shared pattern changes: update `../../knowledge/` in the same task
- This file: only when stable repo-wide rules change
