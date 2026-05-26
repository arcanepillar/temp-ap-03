# CMS — Agent Operating Notes

> You are in `apps/cms/`. Knowledge is at `../../knowledge/`.

## Read First (in order)

1. `../../knowledge/architecture.md` — full platform architecture
2. `../../knowledge/working-rules.md` — non-negotiable rules
3. Task-filtered domain docs (see table below — read only what applies)
4. App docs in `docs/`

## App Summary

Payload CMS 3.x (Next.js-based) — headless CMS for the marketing website. Exposes REST API
consumed by `@arcane/content-client`. Media on Cloudflare R2. Deployed to Railway with Postgres.

## Repo Map

- `src/` — Payload collections, fields, globals, hooks, access control
- `src/collections/` — content type definitions
- `src/payload.config.ts` — Payload config
- `tests/` — Vitest integration tests + Playwright E2E tests

## Commands

- `pnpm dev` — dev server (`cross-env NODE_OPTIONS=--no-deprecation next dev`)
- `pnpm devsafe` — clears .next then dev
- `pnpm build`
- `pnpm generate:types`
- `pnpm generate:importmap`
- `pnpm lint`
- `pnpm test:int`
- `pnpm test:e2e`

## Comment Rules

<!-- IMPORTANT: Do not remove. Standing project rule. -->
- All code must be commented at a senior-developer level: JSDoc/TSDoc on every function, method,
  class, and module explaining what it does and why. Inside function bodies, comment any
  non-obvious invariants, workarounds, or subtle control flow. Comment intent and the why —
  not line-by-line mechanics.

## Constraints

- Payload 3.x: APIs and file structure differ from Payload 2.x — do not assume prior knowledge
- Media handled by `@payloadcms/storage-s3` → R2
- REST API at `/api/[collection]` is the primary integration surface
- Required env: `DATABASE_URL`, `PAYLOAD_SECRET`, `NEXT_PUBLIC_SERVER_URL`
- R2 env: `R2_BUCKET`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_REGION`

## Task-Based Knowledge

| Task                       | Read                                                     |
| -------------------------- | -------------------------------------------------------- |
| Railway deploy             | `../../knowledge/infra/railway.md`                       |
| R2 / media storage         | `../../knowledge/infra/cloudflare.md`                    |
| Caching                    | `../../knowledge/infra/caching.md`                    |
| Content client consumer    | `../../knowledge/packages/content-client.md`             |

## Memory Policy

- App-specific durable findings: update `docs/`
- Shared pattern changes: update `../../knowledge/` in the same task
- This file: only when stable repo-wide agent rules change
