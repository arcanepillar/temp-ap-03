# Canvas — Claude Instructions

> You are working in `apps/canvas/`. Knowledge files are at `../../knowledge/`.
> Always read the repo root `CLAUDE.md` first if you have not done so this session.

## App Summary

Canvas is an embedded BigCommerce admin app that provides a visual drag-and-drop page editor
built on GrapesJS. Merchants compose pages using pre-built blocks, and Canvas compiles clean
HTML/CSS and publishes it directly to the BigCommerce page body via the Content Pages API.
Canonical editor state (GrapesJS project JSON) lives in Cloudflare R2; rendered HTML lives in
the BC page body; only metadata lives in Postgres. Monetized via BC Unified Billing.

## Repo Map

- `lib/auth.ts` — BigCommerce auth wrapper (session, token, verify)
- `lib/db.ts` — Prisma queries + BigCommerceAuthDbAdapter implementation
- `lib/prisma.ts` — Global-cached Prisma client singleton
- `lib/r2.ts` — Cloudflare R2 client, presigned URL helpers, key constants
- `lib/marker.ts` — `ap-editor:start/end` marker parse/build + checksum helpers
- `lib/sanitize.ts` — Server-side HTML sanitizer (per-tier allowlist)
- `lib/platform.ts` — Platform API sync (install/uninstall/context)
- `lib/encryption.ts` — Re-export of AES-256-GCM helpers from @arcane/bigcommerce-auth
- `lib/billing/catalog.ts` — Canvas plan definitions and feature flags
- `lib/services/billing/` — Billing logic, reconciliation, store-info
- `lib/services/plan-enforcer.ts` — Plan feature gating (canManagePages, canUploadMedia, etc.)
- `lib/services/bigcommerce.ts` — BC API helpers: pages, catalog, channels
- `src/server/` — Hono server, routes, static serving
- `src/client/` — React SPA, GrapesJS editor, billing components
- `prisma/schema.prisma` — App-specific Postgres schema
- `types/` — Shared TypeScript contracts
- `docs/` — App-specific product docs

## Commands

```bash
pnpm dev
pnpm lint
pnpm typecheck
pnpm test
pnpm test:coverage
pnpm build        # prisma generate + prisma migrate deploy + Vite client/server build
pnpm build:hono   # Vite client/server build without DB migration
pnpm migrate:deploy
pnpm exec prisma generate
pnpm exec prisma migrate dev
```

## Conventions

- Hono serves the API and Vite React SPA (same pattern as duplicator).
- Route handlers live under `src/server/routes/`.
- Auth all server routes with `getSessionFromRequest(request)`.
- BigCommerce access tokens server-side only; encrypt before DB storage.
- Tenant isolation: all R2 keys prefixed with `stores/{storeHash}/`.
- Project JSON presigned URLs only (never public CDN path). Media images use public CDN.
- Session storeHash is validated server-side before any R2 presigned URL is issued.
- Prisma client output is `lib/generated/prisma`.
- All code must be commented at a senior-developer level: JSDoc/TSDoc on every function,
  method, class, and module explaining what it does and why. Comment intent and the why,
  not line-by-line mechanics.

## Plan Tiers

| Tier    | Price    | Pages | Media Quota | Key Gates |
|---------|----------|-------|-------------|-----------|
| free    | $0       | 1     | 0           | Basic blocks, "Built with Canvas" badge |
| starter | $19/mo   | 5     | 500MB       | Templates, media library, 5 revisions |
| growth  | $49/mo   | 25    | 2GB         | BC product blocks, countdown, 10 revisions |
| pro     | $99/mo   | ∞     | 10GB        | Custom HTML (sanitized), all blocks, 20 revisions |
| agency  | $199/mo  | ∞     | 20GB        | Multi-store (V2), template export, 20 revisions |

## R2 Key Structure

```
stores/{storeHash}/media/{uuid}-{filename}         # Public CDN — merchant images
stores/{storeHash}/projects/{projectId}/rev_{n}.json  # Presigned only — editor state
stores/{storeHash}/settings/logo                   # Public CDN — store logo
stores/shared/runtime/ap-editor-v1.js              # Public CDN — shared runtime JS
```

## Page Body Marker Format

```html
<!-- ap-editor:start projectId="proj_abc123" revision="4" checksum="sha256:..." -->
<style>/* scoped compiled CSS */</style>
<div class="ap-page"><!-- compiled HTML --></div>
<script src="https://cdn.example.com/ap-editor-v1.js" defer></script>
<!-- ap-editor:end -->
```

Checksum covers only the content between start/end markers — not the full page body.

## Required Env

`CLIENT_ID`, `CLIENT_SECRET`, `AUTH_CALLBACK`, `JWT_KEY`, `TOKEN_ENCRYPTION_KEY`, `DATABASE_URL`,
`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_CDN_URL`

## Optional Env

`API_URL`, `LOGIN_URL`, `PORT`, `BIGCOMMERCE_FRAME_ANCESTORS`, `BC_PLAN_ID_STARTER`,
`BC_PLAN_ID_GROWTH`, `BC_PLAN_ID_PRO`, `BC_PLAN_ID_AGENCY`, `BC_APPLICATION_ID`,
`BC_PARTNER_ACCOUNT_UUID`, `BC_ACCOUNT_API_TOKEN`, `BC_UNIFIED_BILLING_API_URL`,
`ENFORCE_EMBED_CHECK`, `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE`

Key flags:
- `ENFORCE_EMBED_CHECK=true` — enables iframe gating; omit = bypass (dev default)
- `AUTH_CALLBACK` — affects cookie security and trusted-origin checks
- Session cookie name: `bc_app_session`

## Validation

- Docs/config/light refactors: `pnpm lint`
- Billing or plan logic: `pnpm test` and `pnpm lint`
- DB-affecting: `pnpm build` (intentional only — runs migrations)

## Task-Based Knowledge (load only what applies)

| Task                          | Read                                                          |
| ----------------------------- | ------------------------------------------------------------- |
| Auth / install / session      | `../../knowledge/bigcommerce/auth-session.md`                |
| Embed security / iframe       | `../../knowledge/bigcommerce/embed-security.md`              |
| Env vars                      | `../../knowledge/bigcommerce/env-and-secrets.md`             |
| Billing / webhooks            | `../../knowledge/bigcommerce/billing-webhooks.md`            |
| BC Unified Billing API        | `../../knowledge/bigcommerce/unified-billing-api.md`         |
| BC content / pages API        | `../../knowledge/bigcommerce/content-api-patterns.md`        |
| Hono / Vite runtime           | `../../knowledge/decisions/0007-hono-vite-embedded-apps.md`  |
| Prisma / DB                   | `../../knowledge/platform/prisma-patterns.md`                |
| Testing                       | `../../knowledge/platform/testing-strategy.md`               |
| Railway deploy                | `../../knowledge/infra/railway.md`                           |

## App Docs

- `docs/overview.md` — feature areas and plan tiers
- `docs/api-surface.md` — full route inventory
- `docs/data-model.md` — Prisma model reference
- `docs/r2-access-model.md` — R2 key structure and tenant isolation design

## Memory Policy

- After each task: update relevant `docs/` files
- Shared pattern changes: update `../../knowledge/` in the same task
- App config / commands: update this file
- Architecture decisions: `../../knowledge/decisions/` — new ADR
