# ADR 0007 — Hono + Vite Embedded App Migration

- Status: `accepted — Duplicator and Widgets default runtime cut over to Hono + Vite; manual embedded smoke pending`
- Date: 2026-05-15
- Deciders: Harsimran

## Context

`apps/duplicator` and `apps/widgets` are Railway-hosted BigCommerce embedded apps that were
previously built on Next.js 16 App Router. Both apps are mostly client-rendered React UIs backed by server route
handlers, Prisma, BigCommerce OAuth/load callbacks, BigCommerce Unified Billing, and app-local
Postgres databases.

The target stack is:

- Hono on Node.js for app backend, API routes, lifecycle callbacks, embed entry gating, and static
  asset serving.
- Vite + React for the merchant/admin SPA.
- Existing app-local Prisma schemas, service layers, hooks, UI components, feature workflows,
  billing behavior, and BigCommerce route URLs preserved.

This decision changes the embedded-app default for `duplicator` and `widgets`. The website remains
Next.js unless separately changed.

## Decision

Migrate both embedded apps to Hono + Vite without changing product behavior or public route
contracts. The migration must be compatibility-first:

1. Add framework-neutral shared helpers for auth/session cookies and embed entry checks.
2. Add non-default Hono/Vite scaffolds while the current Next apps remain runnable.
3. Port route handlers and client routing behind parity tests.
4. Switch `dev`, `build`, and `start` only when each app passes route, service, type, lint, and
   manual embedded smoke validation.
5. Remove Next dependencies only after both apps run on Hono/Vite in production-equivalent mode.

## Can This Be Done In One Go?

It can be done in one migration branch, but not as a blind one-shot rewrite. The safe path is a
single coordinated migration with internal phases and parity checkpoints. A single cutover commit is
acceptable only after the Hono/Vite implementation has all routes, UI paths, and validation in place.

The previous apps had substantial Next coupling:

- Route handlers import `NextRequest` and `NextResponse`.
- `proxy.ts` provides HTML-entry iframe gating.
- Client code uses `next/link`, `next/navigation`, `next/dynamic`, and one `next/image`.
- `widgets` admin UI uses a server layout cookie guard.
- Shared packages currently expose some Next-specific helpers.

## Invariants

- BigCommerce access tokens stay server-side and encrypted at rest.
- Browser code continues to call local app routes only.
- Billing, auth, webhooks, admin checks, and entitlement checks remain server-side.
- Public BigCommerce callback routes stay unchanged:
  - `/api/auth`
  - `/api/load`
  - `/api/uninstall`
  - `/api/removeUser`
  - `/api/billing/webhook`
  - `/api/billing/return`
- Session cookie name and attributes stay compatible:
  - `bc_app_session`
  - `httpOnly`
  - `sameSite: none`
  - `partitioned`
  - secure for HTTPS callback origins
- Railway deployment remains Node-based.
- Prisma migrations remain side-effectful and intentional; build scripts must keep this obvious.

## Expected Implementation Changes

These are implementation changes, not product changes:

- `proxy.ts` becomes Hono HTML-entry middleware.
- App Router file routing becomes SPA routing with Vite history fallback.
- `next/link` becomes a local SPA link component.
- `next/navigation` hooks become local routing hooks or router-library equivalents.
- `next/dynamic({ ssr: false })` becomes normal lazy/client rendering.
- `next/image` becomes a normal `img` or app image component; Next image optimization is not part
  of the Hono/Vite stack.
- `widgets` admin server-layout guard becomes Hono/API-backed server enforcement plus a client
  access screen. Admin API routes remain the real security boundary.
- `metadata` exports become static `index.html` title/meta tags.
- Static asset URLs change from `/_next/*` internals to Vite asset URLs. No external BigCommerce
  route should depend on those internal asset paths.

## Unsupported Or Behavior-Affecting Differences

No app feature should be intentionally removed. These differences must be called out during
cutover:

- Next image optimization will not exist. Current usage must render correctly with standard images.
- Next server components/layouts will not exist. Current pages are mostly client components, but
  any remaining server-only page behavior must move to Hono or app-local API checks.
- Next App Router conventions such as route groups are not runtime concepts in the SPA.
- Any tests importing `next/server` must move to framework-neutral request/response helpers or
  Hono request tests.
- Error reporting imports that target `@arcane/error-reporter/next-server` must move to a Node/Hono
  compatible reporter path.

## Duplicator Route Parity Inventory

UI paths to preserve:

- `/`
- `/billing`
- `/compare`
- `/duplicate`
- `/editor`
- `/history`
- `/layouts`
- `/multipage`
- `/rearrange`
- `/restore`
- `/launch-required`

API paths to preserve:

- `GET /api/auth`
- `GET /api/load`
- `POST /api/logout`
- `GET /api/uninstall`
- `GET /api/removeUser`
- `GET /api/health`
- `GET /api/ready`
- `GET /api/plan`
- `GET /api/platform/context`
- `GET /api/history`
- `GET /api/restore`
- `POST /api/restore/:id/apply`
- `GET /api/layouts/export`
- `POST /api/layouts/import`
- `GET /api/bc/channels`
- `PATCH /api/bc/channels/activate`
- `POST /api/bc/duplicate`
- `GET /api/bc/entities`
- `GET /api/bc/page-snapshot`
- `GET /api/bc/pages`
- `POST /api/bc/pages`
- `GET /api/bc/regions`
- `POST /api/billing/apply-scheduled-change`
- `POST /api/billing/cancel-scheduled-change`
- `POST /api/billing/cancel`
- `POST /api/billing/checkout`
- `POST /api/billing/clear-pending-checkout`
- `GET /api/billing/return`
- `POST /api/billing/schedule-change`
- `GET /api/billing/status`
- `GET /api/billing/upgrade`
- `POST /api/billing/webhook`
- `POST /api/internal/platform-sync`
- `POST /api/internal/rollup`
- `POST /api/internal/trial-reminders`

## Widgets Route Parity Inventory

UI paths to preserve:

- `/`
- `/billing`
- `/placements`
- `/placements/new`
- `/widgets`
- `/widgets/new-template`
- `/widgets/templates/:id/edit`
- `/admin`
- `/admin/widget-templates`
- `/admin/widget-templates/new`
- `/admin/widget-templates/:id`
- `/admin/widget-templates/:id/edit`
- `/launch-required`

API paths to preserve:

- `GET /api/auth`
- `GET /api/load`
- `POST /api/logout`
- `GET /api/uninstall`
- `GET /api/removeUser`
- `GET /api/health`
- `GET /api/ready`
- `GET /api/plan`
- `GET /api/platform/context`
- `GET /api/widget-templates`
- `GET /api/channels/:channelId/templates`
- `POST /api/channels/:channelId/templates/:id/enable`
- `POST /api/channels/:channelId/templates/:id/disable`
- `POST /api/channels/:channelId/templates/:id/update`
- `GET /api/merchant/templates`
- `POST /api/merchant/templates`
- `GET /api/merchant/templates/:id`
- `PUT /api/merchant/templates/:id`
- `DELETE /api/merchant/templates/:id`
- `GET /api/placements`
- `POST /api/placements`
- `PATCH /api/placements/:id`
- `DELETE /api/placements/:id`
- `POST /api/placements/:id/copy`
- `PATCH /api/placements/reorder`
- `GET /api/admin/widget-templates`
- `POST /api/admin/widget-templates`
- `GET /api/admin/widget-templates/:id`
- `PUT /api/admin/widget-templates/:id`
- `DELETE /api/admin/widget-templates/:id`
- `GET /api/admin/widget-templates/:id/configs`
- `POST /api/admin/widget-templates/:id/configs`
- `PUT /api/admin/widget-templates/:id/configs/:cid`
- `DELETE /api/admin/widget-templates/:id/configs/:cid`
- `GET /api/bc/channels`
- `PATCH /api/bc/channels/activate`
- `GET /api/bc/entities`
- `GET /api/bc/pages`
- `GET /api/bc/regions`
- `POST /api/billing/apply-scheduled-change`
- `POST /api/billing/cancel-scheduled-change`
- `POST /api/billing/cancel`
- `POST /api/billing/checkout`
- `POST /api/billing/clear-pending-checkout`
- `GET /api/billing/return`
- `POST /api/billing/schedule-change`
- `GET /api/billing/status`
- `GET /api/billing/upgrade`
- `POST /api/billing/webhook`
- `POST /api/internal/platform-sync`
- `POST /api/internal/rollup`
- `POST /api/internal/trial-reminders`

## Migration Plan

### Phase 0 — Freeze And Inventory

- Capture the route inventories above.
- Keep current Next scripts untouched until Hono/Vite parity exists.
- Record any current app behavior that cannot be reproduced exactly.
- Do not modify Prisma schemas unless a real app feature requires it.

### Phase 1 — Shared Framework-Neutral Primitives

- Split `@arcane/embed` into core helpers plus the existing Next proxy adapter.
- Add framework-neutral helpers for:
  - session cookie options
  - clearing/setting cookie headers
  - iframe/referer checks from a standard `Request`
  - HTML-entry redirect decisions
- Extend `@arcane/bigcommerce-auth` with session resolution from a cookie value or generic request
  cookies while keeping the current `getSession(NextRequest)` wrapper working.

### Phase 2 — Hono Server Scaffolds

For each app, add non-default Hono server files:

- `src/server/index.ts`
- `src/server/app.ts`
- `src/server/embed-gate.ts`
- `src/server/routes/*`
- static Vite asset serving
- SPA history fallback for non-API HTML paths
- health/ready routes

Keep ports unchanged:

- widgets: `3010`
- duplicator: `3020`

Add temporary scripts without replacing current scripts:

- `dev:hono`
- `build:hono`
- `start:hono`
- `smoke:hono`
- `preflight:hono`

### Phase 3 — API Route Port

Port route handlers without changing route paths or response shapes.

Initial migration state: the Hono servers register a lazy compatibility bridge that delegates to
the current Next route handlers for the full API inventory. This is a temporary parity step, not the
final Next-free implementation. Native Hono replacements should land in the order below and remove
bridged registrations as each group reaches parity.

Current native route groups:

- health/ready
- auth/load/logout/uninstall/removeUser lifecycle callbacks
- billing status/upgrade/checkout/return/webhook/scheduled-change/cancel routes
- plan and platform context routes
- common BigCommerce channel/entity/page/region routes
- Duplicator duplicate, history, restore, and layout import/export routes
- Widgets template browser, merchant template, and placement routes
- Widgets admin template/config routes
- internal cron/outbox routes

The temporary Next compatibility bridge has now been removed from the Hono source trees. There are
no active Hono API routes delegated through Next route handlers.

Remaining recommended order:

1. Run embedded smoke validation against the compiled Hono server.
2. Cut over scripts only after parity is proven.
3. Remove the legacy Next runtime files/dependencies after the Hono scripts are active and stable.

All routes must keep server-side session resolution and existing service-layer calls.

### Phase 4 — Vite Client Port

For each app:

- Add `index.html`, `src/client/main.tsx`, and `src/client/App.tsx`.
- Move root providers from `app/layout.tsx` into the Vite root.
- Replace Next route files with SPA route registrations.
- Replace Next navigation imports.
- Preserve context query parameter behavior for embedded BigCommerce navigation.
- Preserve current feature shell/header/nav behavior.
- Preserve `launch-required` as a public HTML route.

Current migration state: the Vite entrypoints route to the existing React screens for the full UI
path inventory. A small app-local navigation shim replaces the client-side `next/link` and
`next/navigation` APIs used by the shared screens. The Hono server injects `LOGIN_URL` into the SPA
shell so `/launch-required` can keep the optional BigCommerce login link. Feature routes are
lazy-loaded; Widgets still has a large lazy editor chunk because CodeMirror/template authoring is
substantial, but it is no longer in the initial route bundle.

### Phase 5 — Widgets Admin Guard

- Keep admin API enforcement through `getAdminSession`.
- Add a Hono endpoint or bootstrap context that tells the SPA whether the current store is allowed
  to view `/admin`.
- Render the same access denied screen for non-admin stores.
- Treat the client guard as UX only; the API guard remains authoritative.

### Phase 6 — Build, Deployment, And Script Cutover

When each app has parity:

- Change `dev` to run the Hono server with Vite middleware/proxy in development.
- Change `build` to run `prisma generate && prisma migrate deploy && vite build && tsc server`.
- Change `start` to run the compiled Hono server.
- Update Railway start/build docs and app summaries.
- Remove Next config, `proxy.ts`, Next env typings, and Next dependencies only after validation.

Current migration state: both apps have been cut over to the Hono runtime. `dev` runs
`tsx watch src/server/index.ts`, `build` runs `prisma generate && prisma migrate deploy` followed by
the Vite client/server build and Hono TypeScript check, and `start` runs `node dist/server/index.mjs`.
`dev:hono`, `build:hono`, and `start:hono` remain as aliases/non-migrating validation commands.
Shared server-safe helpers were split into app-local `lib/http-core.ts`, and Hono-imported
auth/service code avoids the Next-specific `@arcane/embed` adapter and
`@arcane/error-reporter/next-server`. App-level Sentry initialization now uses
`@arcane/error-reporter/node`.

The Hono server entrypoints load app-local dotenv files before starting so local embedded smoke can
reuse `.env.local` files created for the existing Next apps. Real environment variables still win
over file values.

Both apps now also include a `preflight:hono` command that validates the real embedded-smoke
environment before a BigCommerce sandbox install/load test. It checks required OAuth/session/DB
vars, billing vars, callback URL shape, token encryption key format, Widgets `ADMIN_STORE_HASH`,
and prints the Developer Portal callback URLs derived from `AUTH_CALLBACK`.

Legacy App Router API files, Next page wrappers that were replaced by the SPA router, Next config,
Next proxy files, Next instrumentation, `next`, and `@sentry/nextjs` have been removed from both
apps. Some React UI files still live under `app/components` and Widgets route component files remain
under `app/(features)`/`app/admin/widget-templates` until a future source-layout cleanup moves them;
they no longer import Next runtime APIs.

### Phase 7 — Validation

Automated route validation added during migration:

- Duplicator `__tests__/hono-spa.test.ts` asserts every documented UI path serves the Vite shell,
  runtime config is injected, Vite assets use immutable caching, and missing API routes remain JSON
  404s.
- Widgets `__tests__/hono-spa.test.ts` asserts the same behavior for merchant, placement, dynamic
  template editor, admin, and launch-required paths.

Latest automated validation for the production-shaped bundle:

- `pnpm --filter @arcane/duplicator build:hono`
- `pnpm --filter @arcane/widgets build:hono`
- `node --check apps/duplicator/dist/server/index.mjs`
- `node --check apps/widgets/dist/server/index.mjs`
- `rg "next/server|@arcane/error-reporter/next-server|@sentry/nextjs|next/dist" apps/duplicator/dist/server apps/widgets/dist/server`
- `pnpm --filter @arcane/duplicator test -- __tests__/hono-spa.test.ts` (ran full suite: 231 passed)
- `pnpm --filter @arcane/widgets test -- __tests__/hono-spa.test.ts` (ran full suite: 228 passed)
- `pnpm --filter @arcane/duplicator typecheck`
- `pnpm --filter @arcane/widgets typecheck`
- `pnpm --filter @arcane/duplicator lint`
- `pnpm --filter @arcane/widgets lint`
- Added Hono runtime dotenv loading for `.env.${NODE_ENV}.local`, `.env.local`,
  `.env.${NODE_ENV}`, and `.env`, then re-ran `build:hono`, typecheck, lint, generated bundle
  scan, syntax checks, and both `smoke:hono` commands.
- Removed the dead `legacy-api-routes.ts` and `next-route-bridge.ts` files from both Hono server
  trees, then re-ran `build:hono`, typecheck, lint, `hono-spa` suites, `node --check`, and the
  generated bundle scan.
- Added repeatable compiled-server smoke commands:
  - `pnpm --filter @arcane/duplicator smoke:hono`
  - `pnpm --filter @arcane/widgets smoke:hono`
- Added embedded-smoke preflight commands:
  - `pnpm --filter @arcane/duplicator preflight:hono`
  - `pnpm --filter @arcane/widgets preflight:hono`
  - `node --check scripts/hono-embedded-preflight.mjs`
- Cut over the default scripts and removed legacy Next runtime files/dependencies, then re-ran:
  - `pnpm --filter @arcane/duplicator test` (231 passed)
  - `pnpm --filter @arcane/widgets test` (228 passed)
  - `pnpm --filter @arcane/duplicator typecheck`
  - `pnpm --filter @arcane/widgets typecheck`
  - `pnpm --filter @arcane/duplicator lint`
  - `pnpm --filter @arcane/widgets lint`
  - `pnpm --filter @arcane/duplicator build:hono`
  - `pnpm --filter @arcane/widgets build:hono`
  - `pnpm --filter @arcane/duplicator smoke:hono`
  - `pnpm --filter @arcane/widgets smoke:hono`
  - `pnpm install --lockfile-only`

Compiled-server local start smoke also passed with required env values present:

- `PORT=4330 pnpm --filter @arcane/duplicator start:hono`
- `PORT=4331 pnpm --filter @arcane/widgets start:hono`
- `GET /api/health` returned `200`.
- Missing API routes returned JSON `404`.
- `/launch-required` returned the Vite shell.
- Authenticated-shell deep links returned the Vite shell with runtime config injection:
  - Duplicator: `/duplicate`
  - Widgets: `/widgets`
- Vite assets were served with immutable cache headers.
- Missing-session HTML deep links redirected to `/launch-required`.
- Missing-session `GET /api/plan` returned `401`.
- Invalid billing webhook payloads returned `400`.

The local sandbox requires elevated process/network permission for port binding and localhost
requests. The smoke also requires normal production env presence (`CLIENT_ID`, `CLIENT_SECRET`,
`AUTH_CALLBACK`, `JWT_KEY`, and `DATABASE_URL`) because the Hono server now runs the real compiled
production entrypoint. The `smoke:hono` runner injects dummy values for missing required env vars
only for the local smoke process; it does not replace real embedded BigCommerce smoke with real app
credentials and a real database.

The embedded preflight passed against the current app env files for both apps. Current warning:
`ENFORCE_EMBED_CHECK` is not `true`, so iframe/referer gating will not be fully exercised until that
is enabled for the manual BigCommerce sandbox smoke.

Minimum per app before cutover:

- `pnpm --filter @arcane/duplicator test`
- `pnpm --filter @arcane/duplicator lint`
- `pnpm --filter @arcane/duplicator typecheck`
- `pnpm --filter @arcane/duplicator build` when DB migration side effects are intentional
- `pnpm --filter @arcane/widgets test`
- `pnpm --filter @arcane/widgets lint`
- `pnpm --filter @arcane/widgets typecheck`
- `pnpm --filter @arcane/widgets build` when DB migration side effects are intentional

Manual embedded smoke tests:

- BigCommerce install callback creates session and redirects.
- BigCommerce load callback refreshes session and redirects with `context`.
- Deep links reload inside the iframe.
- Missing/expired session redirects to `/launch-required`.
- API routes reject missing sessions.
- Billing checkout, return, webhook, cancel, and scheduled-change flows still reconcile.
- Uninstall clears token but keeps billing records.
- Duplicator duplicate/history/restore/layout workflows work in selected channel.
- Widgets enable/disable/update/placement/merchant-template/admin-template workflows work.

### Phase 8 — Cleanup

- Remove old `app/**` route/page files after equivalent Hono/Vite files are active.
- Remove Next-only test mocks.
- Update AGENTS files and app docs from "Next App Router" to "Hono + Vite React SPA".
- Update package summaries for `@arcane/embed` and `@arcane/bigcommerce-auth`.

## Rollback

Until script cutover, rollback is simply to stop using the non-default Hono/Vite scripts. After
cutover, keep the final Next implementation available in git history and avoid schema changes so
runtime rollback does not require DB rollback.
