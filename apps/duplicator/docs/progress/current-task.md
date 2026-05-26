# Current Task — Hono + Vite Migration — 2026-05-15

## Goal
Migrate the app from the previous legacy runtime to Hono + Vite React SPA while preserving the current
BigCommerce embedded app behavior, API paths, UI paths, Prisma data model, billing behavior, and
feature set.

## Status
**Complete — Hono/Vite migration done. No pending code work.**

Latest update (2026-05-15): created the shared migration ADR at
`knowledge/decisions/0007-hono-vite-embedded-apps.md`, added framework-neutral helpers in
`@arcane/embed` and `@arcane/bigcommerce-auth`, and added non-default Hono/Vite scripts and scaffold
files for Duplicator:

- `pnpm dev:hono`
- `pnpm build:hono`
- `pnpm start:hono`

Follow-up (2026-05-15): added a lazy Hono compatibility bridge for the full current Duplicator API
surface. Hono now registers the existing legacy route handlers for auth/load/uninstall/removeUser,
BigCommerce content routes, duplication/history/restore/layout routes, billing routes, platform
context, and internal cron/outbox routes. This gives the migration server route parity while route
internals are replaced incrementally with native Hono handlers.

Follow-up 2 (2026-05-15): replaced the first bridged route group with native Hono handlers:

- `GET /api/health`
- `GET /api/ready`
- `GET /api/auth`
- `GET /api/load`
- `POST /api/logout`
- `GET /api/uninstall`
- `GET /api/removeUser`

The native logout handler preserves the trusted-origin check before loading auth/session state.
At that point, remaining non-lifecycle API routes still used the compatibility bridge.

Follow-up 3 (2026-05-15): replaced the billing route group with native Hono handlers:

- `GET /api/billing/status`
- `GET /api/billing/upgrade`
- `POST /api/billing/webhook`
- `GET /api/billing/return`
- `POST /api/billing/checkout`
- `POST /api/billing/schedule-change`
- `POST /api/billing/apply-scheduled-change`
- `POST /api/billing/cancel-scheduled-change`
- `POST /api/billing/cancel`
- `POST /api/billing/clear-pending-checkout`

The native billing handlers keep server-side session checks, Unified Billing service calls, checkout
return reconciliation, scheduled change behavior, and webhook validation. Remaining API routes still
use the compatibility bridge.

Follow-up 4 (2026-05-15): replaced the plan/platform route group with native Hono handlers:

- `GET /api/plan`
- `GET /api/platform/context`

These routes keep the same session-scoped plan payload and Platform API context behavior. Remaining
BigCommerce content, duplication/history/restore/layout, and internal cron/outbox routes still use
the compatibility bridge.

Follow-up 5 (2026-05-15): replaced the common BigCommerce content route group with native Hono
handlers:

- `GET /api/bc/channels`
- `PATCH /api/bc/channels/activate`
- `GET /api/bc/entities`
- `GET /api/bc/page-snapshot`
- `GET /api/bc/pages`
- `POST /api/bc/pages`
- `GET /api/bc/regions`

These handlers keep server-side session checks, access-token checks, plan/channel entitlement
checks, Platform channel snapshot enqueueing, page/entity/region response shapes, and page creation
validation. Remaining duplication/history/restore/layout and internal cron/outbox routes still use
the compatibility bridge.

Follow-up 6 (2026-05-15): replaced the smaller Duplicator workflow route group with native Hono
handlers:

- `GET /api/history`
- `GET /api/restore`
- `POST /api/restore/:id/apply`
- `GET /api/layouts/export`
- `POST /api/layouts/import`

These handlers keep plan gates, channel entitlement checks, restore ownership checks, JSON layout
export headers, layout import validation, publish calls, and best-effort duplication logging.
At that point, `POST /api/bc/duplicate` remained bridged because it is the larger end-to-end
duplication workflow. Internal cron/outbox routes also still used the compatibility bridge.

Follow-up 7 (2026-05-15): replaced the main duplication workflow with a native Hono handler:

- `POST /api/bc/duplicate`

The native handler keeps the existing same-channel guard, plan/channel checks, optional destination
page creation, source snapshot reads, selective payload building, merge strategies, restore-point
capture, publish call, best-effort SEO copy, free-plan counters, first-channel activation fallback,
success/failure duplication logging, and usage events. Duplicator's remaining bridged API routes are
now only the internal cron/outbox routes.

Follow-up 8 (2026-05-15): replaced the internal cron/outbox route group with native Hono handlers:

- `POST /api/internal/platform-sync`
- `POST /api/internal/rollup`
- `POST /api/internal/trial-reminders`

These handlers keep `CRON_SECRET` bearer-token enforcement, platform outbox draining, usage rollup
aggregation/pruning, Platform usage-summary enqueueing, trial reminder email behavior, and matching
error response shapes. The temporary compatibility bridge no longer registers active Duplicator API
routes.

Follow-up 9 (2026-05-15): replaced the temporary Vite placeholder with a real SPA route dispatcher
for all documented Duplicator UI paths:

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

The SPA entrypoint now reuses the existing React screens, root providers, feature shell, plan gates,
channel/session context, and toaster. Added an app-local navigation shim for the client-side
`Link`, pathname, search-param, and router APIs those screens used from the previous runtime. Hono now injects
`LOGIN_URL` into the Vite shell so `/launch-required` can preserve the optional BigCommerce login
link. Feature routes are lazy-loaded to keep the initial Vite bundle close to route-based Next
behavior.

Follow-up 10 (2026-05-15): added a production-shaped Hono server build:

- `vite.server.config.ts` builds `src/server/index.ts` to `dist/server/index.mjs`.
- `pnpm build:hono` now runs the Vite client build, Vite server build, and Hono TypeScript check.
- `pnpm start:hono` now runs `node dist/server/index.mjs`.
- Shared app HTTP helpers were split into `lib/http-core.ts` so Hono-imported services can use
  `createHttpError`, `parsePositiveInteger`, and error-message normalization without pulling in
  framework-specific server request types.
- `lib/auth.ts` now imports `APP_SESSION_COOKIE` from the neutral `@arcane/embed/core` entrypoint,
  keeping the Hono server bundle away from the legacy embed adapter.
- Legacy route helpers remain in `lib/http.ts` for the current production Next scripts.

Follow-up 11 (2026-05-15): removed the dead Hono compatibility bridge:

- Deleted `src/server/legacy-api-routes.ts`.
- Deleted the temporary route bridge.
- Removed the no-op legacy route registration from `src/server/app.ts`.
- Confirmed the active Hono `src/server` tree has no legacy framework imports and no bridge
  references.

Follow-up 12 (2026-05-16): added a repeatable compiled-server smoke runner:

- `scripts/hono-smoke.mjs` starts `dist/server/index.mjs`, waits for `/api/health`, runs the
  compiled-server smoke assertions, and terminates the child process.
- `pnpm smoke:hono` now runs the Duplicator smoke on port `4330` by default.
- The runner accepts `HONO_SMOKE_PORT` or `HONO_SMOKE_URL` overrides.
- The runner injects dummy required env values only when they are missing, so local smoke can
  validate missing-session and static-shell behavior without a real database connection.

Follow-up 13 (2026-05-16): added Hono runtime dotenv loading:

- `src/server/load-env.ts` loads app-local env files before the Hono server starts.
- Load order preserves real `process.env` values, then reads `.env.${NODE_ENV}.local`,
  `.env.local`, `.env.${NODE_ENV}`, and `.env`.
- This lets `dev:hono`, `start:hono`, and real embedded smoke reuse the existing
  `apps/duplicator/.env.local` convention instead of requiring every variable to be exported.

Follow-up 14 (2026-05-16): added embedded-smoke preflight validation:

- `scripts/hono-embedded-preflight.mjs` validates the real Hono sandbox env before BigCommerce
  install/load smoke.
- `pnpm preflight:hono` now checks required OAuth/session/database vars, Unified Billing vars,
  callback URL shape, JWT length, `TOKEN_ENCRYPTION_KEY` byte length, and Platform API env
  completeness.
- The command prints the Developer Portal callback URLs derived from `AUTH_CALLBACK`.
- Current repo env preflight passes; current warning is that `ENFORCE_EMBED_CHECK` is not `true`,
  so iframe/referer gating still needs to be enabled for the manual embedded smoke.

Follow-up 15 (2026-05-16): cut over the default runtime to Hono + Vite:

- `dev`, `build`, and `start` now run the Hono/Vite runtime.
- `build` preserves the intentional `prisma generate && prisma migrate deploy` behavior before the
  Vite client/server build.
- Removed legacy framework API files, replaced page wrappers, legacy runtime config and HTML gate,
  legacy instrumentation, `lib/http.ts`, `lib/request-context.ts`, legacy runtime dependency, and the old Sentry adapter.
- Hono server startup initializes Sentry through `@arcane/error-reporter/node`.
- Route tests now exercise `createApp().request(...)` instead of importing legacy route handlers.

The current production app now uses the Hono/Vite scripts by default. Manual embedded smoke
validation is still pending before deployment confidence is complete.

Validation:

- `pnpm --filter @arcane/embed test`
- `pnpm --filter @arcane/embed typecheck`
- `pnpm --filter @arcane/embed build`
- `pnpm --filter @arcane/bigcommerce-auth test`
- `pnpm --filter @arcane/bigcommerce-auth typecheck`
- `pnpm --filter @arcane/bigcommerce-auth build`
- `pnpm --filter @arcane/duplicator build:hono`
- `node --check apps/duplicator/dist/server/index.mjs`
- `rg "legacy framework imports" apps/duplicator/dist/server`
- `pnpm --filter @arcane/duplicator test -- __tests__/hono-bridge.test.ts` (ran full suite: 218 passed)
- `pnpm --filter @arcane/duplicator test -- __tests__/hono-spa.test.ts` (ran full suite: 231 passed)
- `pnpm --filter @arcane/duplicator typecheck`
- `pnpm --filter @arcane/duplicator lint`
- bridge cleanup validation:
  - `pnpm --filter @arcane/duplicator build:hono`
  - `pnpm --filter @arcane/duplicator typecheck`
  - `pnpm --filter @arcane/duplicator lint`
  - `pnpm --filter @arcane/duplicator test -- __tests__/hono-spa.test.ts` (ran full suite: 231 passed)
  - `node --check apps/duplicator/dist/server/index.mjs`
  - generated bundle scan for legacy runtime and bridge references returned no matches
- `node --check scripts/hono-smoke.mjs`
- `pnpm --filter @arcane/duplicator smoke:hono`
- Hono dotenv validation:
  - `pnpm --filter @arcane/duplicator build:hono`
  - `pnpm --filter @arcane/duplicator typecheck`
  - `pnpm --filter @arcane/duplicator lint`
  - `node --check apps/duplicator/dist/server/index.mjs`
  - generated bundle scan for legacy runtime and bridge references returned no matches
  - `pnpm --filter @arcane/duplicator smoke:hono`
- Hono embedded preflight validation:
  - `node --check scripts/hono-embedded-preflight.mjs`
  - dummy env preflight validation for Duplicator
  - `pnpm --filter @arcane/duplicator preflight:hono`
  - `pnpm --filter @arcane/duplicator lint`
- Hono cutover validation:
  - `pnpm --filter @arcane/duplicator test` (231 passed)
  - `pnpm --filter @arcane/duplicator typecheck`
  - `pnpm --filter @arcane/duplicator lint`
  - `pnpm --filter @arcane/duplicator build:hono`
  - `pnpm --filter @arcane/duplicator smoke:hono`
  - `pnpm install --lockfile-only`
- Local Hono deep-link smoke on port `4320`: `/`, `/duplicate`, `/history`, `/launch-required`
  returned the Vite shell with runtime config injection.
- `PORT=4020 pnpm --filter @arcane/duplicator start:hono` plus `GET /api/health`
- `PORT=4020 pnpm --filter @arcane/duplicator start:hono` plus `POST /api/billing/webhook`
  missing-payload validation
- Compiled `start:hono` smoke on port `4330` with required env values present:
  - `GET /api/health` returned `200`
  - missing API route returned JSON `404`
  - `/launch-required` returned the Vite shell
  - `/duplicate` returned the Vite shell with runtime config injection when a non-expired session
    cookie was present
  - Vite JS asset returned `200` with immutable cache headers
  - missing-session `/duplicate` redirected to `/launch-required`
  - missing-session `GET /api/plan` returned `401`
  - invalid `POST /api/billing/webhook` payload returned `400`

Remaining work is tracked in ADR 0007. Manual BigCommerce embedded smoke is still required for
billing callbacks, auth callbacks, entitlement checks, browser interaction checks, and iframe
gating before deploy/cutover confidence is complete.

---

## Previous Task

## Goal
Simplify the page-duplicator app by removing widget preview and cross-channel duplication,
dropping the billing drawer in favor of the routed billing page, and hardening the server routes
so the same-channel-only workflow is enforced cleanly.

## Status
**Complete.**

Latest billing follow-up (2026-05-10): hardened the shared `@arcane/bigcommerce-billing` transport
so `BC_UNIFIED_BILLING_API_URL` is normalized before requests. The preferred value remains the API
origin (`https://api.bigcommerce.com` or `http://localhost:4010`), but the client now also tolerates
`/accounts/{partnerAccountUuid}` and full `/accounts/{partnerAccountUuid}/graphql` endpoint values
without duplicating the path and causing upstream 404s during cancel or schedule-change flows.

Latest unified billing follow-up (2026-05-10): Duplicator now uses an app-owned billing catalog
backed by `@arcane/billing` for plan metadata, quotes, product-level resolution, entitlements, and
channel policy helpers. Existing `{ tier, channelIds }` routes remain compatible while also
accepting canonical `{ planKey, channelIds, interval }` input, and billing snapshots now include
compact entitlement/channel metadata for Platform API sync.

Latest Platform API architecture follow-up (2026-05-10): Platform API is now treated as an
optional control plane. Duplicator keeps runtime install/session, token, plan, billing, and
duplication data in its app-local DB, enqueues `PlatformSyncEvent` rows after local lifecycle and
billing changes, and retries them through `/api/internal/platform-sync`. Cross-app banner context
now reports explicit Platform availability/eligibility so UI does not confuse Platform outages with
missing companion apps.

Latest DB repair follow-up (2026-05-09): added the missing `AppEvent` Prisma migration for
app-local usage events and Platform API rollups. The Duplicator database now has the
`public."AppEvent"` table and migrations report up to date.

Latest Platform API follow-up (2026-05-05): install/load/uninstall callbacks now sync lifecycle
state to Platform API via `@arcane/platform-client` when `PLATFORM_API_URL` and
`PLATFORM_API_TOKEN` are configured. Sync failures are non-fatal so BigCommerce lifecycle callbacks
continue to rely on the app-local DB.

Latest follow-up (2026-05-04): added `__tests__/auth-routes.test.ts` covering install, load, logout,
uninstall, and removeUser routes (14 tests). Same coverage added to widgets via
`apps/widgets/__tests__/auth-routes.test.ts` (14 tests). Both suites pass. Documentation backlog
also cleared. `data-model.md` updated with
uninstall-safe plan/billing retention and explicit TRIALING/PAST_DUE billing-status semantics.
`security.md` updated with billing-return replay protection and cross-channel rejection invariant.
`backlog.md` documentation items resolved.

Latest follow-up (2026-04-30): completed the monorepo compliance shared-package pass with Widgets.
Stable auth, embed, token encryption, Unified Billing client/subscription helpers, shared app-shell
channel state, and common UI primitives now live in `packages/*`; app files keep thin
compatibility wrappers and app-specific Prisma/domain logic remains local.

Validation follow-up (2026-04-30): `pnpm --filter @arcane/duplicator build` now passes with the
workspace-root Turbopack/output tracing config. Prisma found no pending migrations before the
Previous production build compiled, typechecked, and generated static pages.

## What Changed

### Product Shape

- Removed the widget preview feature from the runtime UI and API surface.
- Disabled cross-channel duplication. The app now creates pages and publishes content only in the
  selected channel, and same-page rearrange/save also stays within that channel.
- Removed the billing drawer and kept the routed billing page as the only billing surface.

### Server Hardening

- Added shared positive-integer parsing in `lib/http.ts` and used it in route handlers that
  previously accepted loose numeric input.
- Added `lib/services/channel-access.ts` to centralize plan-aware channel entitlement checks.
- Enforced covered-channel checks in duplicate, page list/create, snapshot, restore, history-adjacent,
  and layout import/export routes.
- Fixed billing return handling so completed or stale return URLs do not reapply outdated
  billing-change state.
- Expanded paid billing-status handling so `TRIALING` counts as paid access and `PAST_DUE` is mapped
  explicitly instead of falling through.

### UI / Workflow Cleanup

- Removed destination-channel selection from the duplicate flow.
- Removed preview buttons, preview panels, preview modal code, and the preview feature flag.
- Removed billing drawer component code and updated comments/copy to point to the billing page.
- Renamed the feature-home compare copy away from "Diff & Preview" to match the removed feature.

### Notes Preserved For Future Reuse

- Historical preview implementation details remain in the deep-dive docs as removed/deferred notes.
  The old stack was:
  - `/api/bc/widget-preview`
  - `hooks/use-widget-preview.ts`
  - `widget-preview-panel.tsx` / `preview-modal.tsx`
  - client-side build flag `NEXT_PUBLIC_ENABLE_INLINE_WIDGET_PREVIEW`
- Historical cross-channel implementation notes also remain in deep-dive docs. The old shape used
  `destChannelId` through the duplicate route so destination snapshot, publish, restore, and SEO
  work could target a different channel than the source.

## Tests Added Or Updated

- Added duplicate-route coverage for:
  - rejecting cross-channel requests
  - creating/publishing new pages in the selected channel only
- Updated billing return tests for:
  - `TRIALING` subscriptions
  - replayed completed checkout returns

## Validation

- `pnpm lint`
- `pnpm test` -> 13 files, 171 tests passed

## Follow-On Notes

- Deep-dive docs were adjusted so removed preview/cross-channel behavior is kept as implementation
  reference without reading like current product behavior.

## UI Polish Follow-Up (2026-05-24)

- Added `BillingStatusBanner` component at
  `src/client/components/app-shell/billing-status-banner.tsx`. Reads from `useBillingStatus()`;
  shows a dismissible amber or red banner for `trialing`, scheduled cancellation, or `past_due`
  billing states. Mounted in `features/layout.tsx` (between AppNav and main) and also rendered
  in `FeatureHome` (which does not use the features layout).
- Added Getting Started checklist to `FeatureHome`. Uses `useDuplicationHistory(true)` to check if
  the merchant has completed their first duplication. Disappears automatically once that step is
  done. Shows three steps: duplicate, history, restore — each with a nav shortcut button.
- Validated: `pnpm --filter @arcane/duplicator typecheck` and `pnpm --filter @arcane/duplicator lint` pass.

## Billing Scroll And Parity Follow-Up (2026-05-24)

- Updated the routed billing page to use the same embedded-shell containment as Widgets and Widget
  Creator: the route fills the fixed shell with `min-h-0 flex-1`, keeps the billing header fixed,
  and scrolls long plan content in an internal `overflow-y-auto` region.
- Confirmed Duplicator is on the same current billing flow as the other apps: pending-checkout
  recovery, scheduled changes, cancellation, free-channel selection, and the shared `PlanSelector`.
  App-specific differences remain limited to the Duplicator billing catalog, plan copy, usage
  metrics, and cross-sell copy.
- The shared `@arcane/ui` `PlanSelector` now treats selecting the already-current Free card as a
  local no-op/reset, so a merchant previewing a paid plan cannot accidentally trigger the
  paid-to-free cancellation flow while Duplicator is already on Free.
- The billing page and `/api/billing/cancel` route also guard the already-free state directly. A
  stray cancellation request for a free store now returns a successful no-op instead of logging
  "This store does not have an active subscription to cancel."
- Verified `pnpm --filter @arcane/duplicator typecheck` and `pnpm --filter @arcane/duplicator
  build:hono` pass.

## Database Reset Follow-Up (2026-05-16)

- Replaced the historical Prisma migration chain with one fresh baseline migration:
  `prisma/migrations/20260516000000_init/migration.sql`.
- Reset the configured Duplicator Postgres database and applied only the fresh baseline migration.
- Regenerated the Prisma client and verified `prisma migrate status` reports one migration with the
  database schema up to date.
- Verified all public app tables were empty after reset.

## Platform API Optionality Follow-Up (2026-05-16)

- `/api/uninstall` now treats Platform uninstall sync as fire-and-forget, matching install/load.
  Local BigCommerce uninstall cleanup completes even if optional Platform sync throws.
- Added route coverage proving uninstall still returns success when Platform sync fails.
- Added outbox coverage for both disabled Platform config and configured-but-failing Platform
  delivery. Missing config skips delivery; failed delivery marks the event failed for retry instead
  of throwing into merchant-facing flows.
