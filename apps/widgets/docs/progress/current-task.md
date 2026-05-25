## Current Task — Pricing Redesign 2026-05-24

### Goal

Remove merchant-authored widget templates from the Widgets app, introduce a new plan matrix with
per-tier enabled-template caps, add a premium template gate (Pro+), and add the page template
install feature (Pro+). Merchant template authoring moves to the separate Widget Creator app.

### Status

**Complete — backend, service layer, UI removal, new page template routes, admin CRUD, and docs all updated. UI for page template browser + admin panel pending.**

### What Changed

**Plan matrix and types**
- `types/plan.ts` — replaced `merchantTemplates: boolean` with `maxEnabledTemplates: number | null`, `premiumTemplates: boolean`, `pageTemplates: boolean`
- `lib/billing/catalog.ts` — updated `WIDGETS_CATALOG_VERSION` to `'2026-05-24'`, rewrote `WIDGETS_PLAN_FEATURES` for all four tiers, updated plan descriptions and feature bullets

**Service layer**
- `lib/services/plan-enforcer.ts` — updated `canPerformAction` union type to `'placementHistory' | 'premiumTemplates' | 'pageTemplates'`; added `getMaxEnabledTemplates(tier)` helper
- `lib/services/channel-templates.ts` — added `planTier` as 5th parameter to `enableTemplate()`; added premium gate (minTier vs planTier) and enable count gate (store-wide, not per-channel)
- `lib/services/admin-page-templates.ts` — new file: admin CRUD + merchant-facing `listActivePageTemplateGroups(planTier)` with `locked` flag

**Schema**
- `prisma/schema.prisma` — added `PageTemplateGroup` and `PageTemplateGroupItem` models; added `pageTemplateItems` back-relation on `WidgetConfig`
- Prisma client regenerated (`pnpm exec prisma generate`)
- Migration intentionally deferred (run `pnpm exec prisma migrate dev --name add-page-template-groups` when ready to apply)

**Routes**
- `src/server/widgets-template-routes.ts` — enable route now passes `plan.tier` to `enableTemplate()`; all 5 merchant template routes return 410 Gone
- `src/server/widgets-admin-routes.ts` — added 7 page template group admin routes (`/api/admin/page-templates/**`)
- `src/server/page-template-routes.ts` — new file: `GET /api/page-templates` (list with lock), `POST /api/page-templates/:id/install` (Pro+ gate, auto-enable items, create placements)
- `src/server/app.ts` — registered `registerPageTemplateRoutes`

**UI removal (merchant templates)**
- `src/client/features/widgets/page.tsx` — removed merchant template section, handler, and related imports
- `src/client/App.tsx` — removed lazy imports and routes for `NewMerchantTemplatePage` and `EditMerchantTemplatePage`
- `src/client/features/placements/new/page.tsx` — removed `merchantTemplateId` param and `merchantWidgetTemplateId` from create call
- Deleted: `hooks/use-merchant-templates.ts`, `src/client/components/widgets/merchant-template-editor-form.tsx`, `src/client/components/widgets/merchant-template-section.tsx`, `src/client/features/widgets/templates/[id]/edit/` (directory)

**Tests**
- `__tests__/channel-templates.test.ts` — added `planTier` arg to all `enableTemplate()` calls; added `ctCountMock.mockResolvedValue(0)`
- `__tests__/plan-enforcer.test.ts` — replaced `merchantTemplates` assertions with `premiumTemplates`, `pageTemplates`, `maxEnabledTemplates`
- `__tests__/billing-webhook-reconcile.test.ts` — updated `catalogVersion` to `'2026-05-24'` (2 occurrences)
- Deleted: `__tests__/merchant-templates.test.ts`

**Docs**
- `docs/features.md` — full rewrite: new plan matrix, page templates feature, updated entitlement table
- `docs/domain-rules.md` — updated plan enforcement, enable limit/premium gate, page template invariants, uninstall cleanup
- `docs/api-surface.md` — added update route, new page template routes, split admin section, deprecated routes with 410
- `docs/data-model.md` — `MerchantWidgetTemplate` marked legacy, `PageTemplateGroup`/`PageTemplateGroupItem` added, `PlanFeatures` updated
- `CLAUDE.md` — updated App Summary, Repo Map, and hooks description

**UI (2026-05-24 follow-up)**
- `hooks/use-page-templates.ts` — SWR hook + install mutation, revalidates placements on success
- `hooks/use-admin-page-templates.ts` — admin CRUD hook (create/update/delete group + add/remove item)
- `src/client/features/page-templates/page.tsx` — merchant-facing grid with locked cards and upgrade prompts
- `src/client/features/page-templates/install-modal.tsx` — new-page / existing-page install flow with BC pages + regions selectors
- `src/client/admin/page-templates/page.tsx` — admin CRUD with inline item management (collapsible rows)
- `App.tsx` — lazy imports + routes for `/page-templates` and `/admin/page-templates`
- `src/client/components/app-shell/app-nav.tsx` — added Page Templates nav item (requiredTier: 'pro')
- `hooks/use-admin-templates.ts` — exported `WidgetTemplateWithConfigs` type; hook now returns that type
- `lib/services/admin-templates.ts` — `listWidgetTemplates` now includes configs (admin-only, not hot-path)

### Remaining

- **Prisma migration**: `pnpm exec prisma migrate dev --name add-page-template-groups` (run when intentionally deploying DB changes)

---

## Previous Task — Hono + Vite Migration — 2026-05-15

### Goal
Migrate the app from the previous legacy runtime to Hono + Vite React SPA while preserving the current
BigCommerce embedded app behavior, API paths, UI paths, admin routes, Prisma data model, billing
behavior, template/placement workflows, and feature set.

### Status
**In progress — Hono/Vite runtime cut over, manual embedded smoke pending.**

Created the shared migration ADR at `knowledge/decisions/0007-hono-vite-embedded-apps.md`, added
framework-neutral helpers in `@arcane/embed` and `@arcane/bigcommerce-auth`, and added non-default
Hono/Vite scripts and scaffold files for Widgets:

- `pnpm dev:hono`
- `pnpm build:hono`
- `pnpm start:hono`

The current production app now uses the Hono/Vite scripts by default. Manual embedded smoke
validation is still pending before deployment confidence is complete.

Follow-up (2026-05-15): added a lazy Hono compatibility bridge for the full current Widgets API
surface. Hono now registers the existing legacy route handlers for auth/load/uninstall/removeUser,
template browser routes, merchant template routes, placement routes, admin template/config routes,
BigCommerce content routes, billing routes, platform context, and internal cron/outbox routes. This
gives the migration server route parity while route internals are replaced incrementally with native
Hono handlers.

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

These routes keep the same session-scoped plan payload, Widgets admin-store flag, and Platform API
context behavior. Remaining template, placement, admin, BigCommerce content, and internal
cron/outbox routes still use the compatibility bridge.

Follow-up 5 (2026-05-15): replaced the common BigCommerce content route group with native Hono
handlers:

- `GET /api/bc/channels`
- `PATCH /api/bc/channels/activate`
- `GET /api/bc/entities`
- `GET /api/bc/pages`
- `GET /api/bc/regions`

These handlers keep server-side session checks, access-token checks, plan/channel entitlement
checks, Platform channel snapshot enqueueing, and page/entity/region response shapes. Remaining
template, placement, admin, and internal cron/outbox routes still use the compatibility bridge.

Follow-up 6 (2026-05-15): replaced the Widgets template and merchant-template route group with
native Hono handlers:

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

These handlers keep plan visibility, channel/template enablement checks, BigCommerce widget template
provision/update calls, merchant-template Plus gating, authoring validation, and delete semantics.

Follow-up 7 (2026-05-15): replaced the Widgets placement route group with native Hono handlers:

- `GET /api/placements`
- `POST /api/placements`
- `PATCH /api/placements/:id`
- `DELETE /api/placements/:id`
- `POST /api/placements/:id/copy`
- `PATCH /api/placements/reorder`

These handlers keep channel entitlement checks, BigCommerce placement create/delete/copy calls,
local placement updates, reorder semantics, and placement-saved usage events. Remaining Widgets API
bridge coverage is now admin template/config routes plus internal cron/outbox routes.

Follow-up 8 (2026-05-15): replaced the Widgets admin template/config route group with native Hono
handlers:

- `GET /api/admin/widget-templates`
- `POST /api/admin/widget-templates`
- `GET /api/admin/widget-templates/:id`
- `PUT /api/admin/widget-templates/:id`
- `DELETE /api/admin/widget-templates/:id`
- `GET /api/admin/widget-templates/:id/configs`
- `POST /api/admin/widget-templates/:id/configs`
- `PUT /api/admin/widget-templates/:id/configs/:cid`
- `DELETE /api/admin/widget-templates/:id/configs/:cid`

These handlers keep `ADMIN_STORE_HASH` server-side enforcement, admin template CRUD, sparse update
semantics, authoring validation, version bump behavior, config CRUD, and required-field response
shapes. Widgets' remaining bridged API routes are now only the internal cron/outbox routes.

Follow-up 9 (2026-05-15): replaced the internal cron/outbox route group with native Hono handlers:

- `POST /api/internal/platform-sync`
- `POST /api/internal/rollup`
- `POST /api/internal/trial-reminders`

These handlers keep `CRON_SECRET` bearer-token enforcement, platform outbox draining, usage rollup
aggregation/pruning, Platform usage-summary enqueueing, trial reminder email behavior, and matching
error response shapes. The temporary compatibility bridge no longer registers active Widgets API
routes.

Follow-up 10 (2026-05-15): replaced the temporary Vite placeholder with a real SPA route dispatcher
for all documented Widgets UI paths:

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

The SPA entrypoint now reuses the existing React screens, root providers, feature shell,
channel/session context, toaster, dynamic merchant-template editor params, dynamic admin template
params, and a client admin access screen backed by the existing server-side plan/admin flag.
Added an app-local navigation shim for the client-side `Link`, pathname, params, search-param, and
router APIs those screens used from the previous runtime. Hono now injects `LOGIN_URL` into the Vite shell so
`/launch-required` can preserve the optional BigCommerce login link. Previous image optimization is not
part of the Vite runtime, so widget/card previews now render with standard `<img>` elements.
Feature routes are lazy-loaded. The CodeMirror-backed template authoring/editor path is split into
separate editor, CodeMirror core, and CodeMirror language-parser chunks.

Follow-up 11 (2026-05-15): added a production-shaped Hono server build:

- `vite.server.config.ts` builds `src/server/index.ts` to `dist/server/index.mjs`.
- `pnpm build:hono` now runs the Vite client build, Vite server build, and Hono TypeScript check.
- `pnpm start:hono` now runs `node dist/server/index.mjs`.
- Shared app HTTP helpers were split into `lib/http-core.ts` so Hono-imported services and
  `lib/admin-auth.ts` can use `createHttpError`, `parsePositiveInteger`, and error-message
  normalization without pulling in framework-specific server request types.
- `lib/auth.ts` now imports `APP_SESSION_COOKIE` from the neutral `@arcane/embed/core` entrypoint,
  keeping the Hono server bundle away from the legacy embed adapter.
- `lib/admin-auth.ts` now exposes a generic `Request` path for Hono while preserving server-side
  `ADMIN_STORE_HASH` enforcement. Legacy route helpers remain in `lib/http.ts` for the
  current production Next scripts.

Follow-up 12 (2026-05-15): removed the dead Hono compatibility bridge:

- Deleted `src/server/legacy-api-routes.ts`.
- Deleted the temporary route bridge.
- Removed the no-op legacy route registration from `src/server/app.ts`.
- Confirmed the active Hono `src/server` tree has no legacy framework imports and no bridge
  references.

Follow-up 13 (2026-05-16): added a repeatable compiled-server smoke runner:

- `scripts/hono-smoke.mjs` starts `dist/server/index.mjs`, waits for `/api/health`, runs the
  compiled-server smoke assertions, and terminates the child process.
- `pnpm smoke:hono` now runs the Widgets smoke on port `4331` by default.
- The runner accepts `HONO_SMOKE_PORT` or `HONO_SMOKE_URL` overrides.
- The runner injects dummy required env values only when they are missing, so local smoke can
  validate missing-session and static-shell behavior without a real database connection.

Follow-up 14 (2026-05-16): added Hono runtime dotenv loading:

- `src/server/load-env.ts` loads app-local env files before the Hono server starts.
- Load order preserves real `process.env` values, then reads `.env.${NODE_ENV}.local`,
  `.env.local`, `.env.${NODE_ENV}`, and `.env`.
- This lets `dev:hono`, `start:hono`, and real embedded smoke reuse the existing
  `apps/widgets/.env.local` convention instead of requiring every variable to be exported.

Follow-up 15 (2026-05-16): added embedded-smoke preflight validation:

- `scripts/hono-embedded-preflight.mjs` validates the real Hono sandbox env before BigCommerce
  install/load smoke.
- `pnpm preflight:hono` now checks required OAuth/session/database vars, Unified Billing vars,
  callback URL shape, JWT length, `TOKEN_ENCRYPTION_KEY` byte length, Widgets `ADMIN_STORE_HASH`,
  and Platform API env completeness.
- The command prints the Developer Portal callback URLs derived from `AUTH_CALLBACK`.
- Current repo env preflight passes; current warning is that `ENFORCE_EMBED_CHECK` is not `true`,
  so iframe/referer gating still needs to be enabled for the manual embedded smoke.

Follow-up 16 (2026-05-16): cut over the default runtime to Hono + Vite:

- `dev`, `build`, and `start` now run the Hono/Vite runtime.
- `build` preserves the intentional `prisma generate && prisma migrate deploy` behavior before the
  Vite client/server build.
- Removed legacy framework API files, replaced page wrappers, `next.config.ts`, the old HTML gate,
  legacy instrumentation, `lib/http.ts`, `lib/request-context.ts`, legacy runtime dependency, and the old Sentry adapter.
- Hono server startup initializes Sentry through `@arcane/error-reporter/node`.
- Route tests now exercise `createApp().request(...)` instead of importing legacy route handlers.

Validation:

- `pnpm --filter @arcane/embed test`
- `pnpm --filter @arcane/embed typecheck`
- `pnpm --filter @arcane/embed build`
- `pnpm --filter @arcane/bigcommerce-auth test`
- `pnpm --filter @arcane/bigcommerce-auth typecheck`
- `pnpm --filter @arcane/bigcommerce-auth build`
- `pnpm --filter @arcane/widgets build:hono`
- `node --check apps/widgets/dist/server/index.mjs`
- `rg "legacy framework imports" apps/widgets/dist/server`
- `pnpm --filter @arcane/widgets test -- __tests__/hono-bridge.test.ts` (ran full suite: 213 passed)
- `pnpm --filter @arcane/widgets test -- __tests__/hono-spa.test.ts` (ran full suite: 228 passed)
- `pnpm --filter @arcane/widgets typecheck`
- `pnpm --filter @arcane/widgets lint`
- bridge cleanup validation:
  - `pnpm --filter @arcane/widgets build:hono`
  - `pnpm --filter @arcane/widgets typecheck`
  - `pnpm --filter @arcane/widgets lint`
  - `pnpm --filter @arcane/widgets test -- __tests__/hono-spa.test.ts` (ran full suite: 228 passed)
  - `node --check apps/widgets/dist/server/index.mjs`
  - generated bundle scan for legacy runtime and bridge references returned no matches
- `node --check scripts/hono-smoke.mjs`
- `pnpm --filter @arcane/widgets smoke:hono`
- Hono dotenv validation:
  - `pnpm --filter @arcane/widgets build:hono`
  - `pnpm --filter @arcane/widgets typecheck`
  - `pnpm --filter @arcane/widgets lint`
  - `node --check apps/widgets/dist/server/index.mjs`
  - generated bundle scan for legacy runtime and bridge references returned no matches
  - `pnpm --filter @arcane/widgets smoke:hono`
- Hono embedded preflight validation:
  - `node --check scripts/hono-embedded-preflight.mjs`
  - dummy env preflight validation for Widgets
  - `pnpm --filter @arcane/widgets preflight:hono`
  - `pnpm --filter @arcane/widgets lint`
- Hono cutover validation:
  - `pnpm --filter @arcane/widgets test` (228 passed)
  - `pnpm --filter @arcane/widgets typecheck`
  - `pnpm --filter @arcane/widgets lint`
  - `pnpm --filter @arcane/widgets build:hono`
  - `pnpm --filter @arcane/widgets smoke:hono`
  - `pnpm install --lockfile-only`
- Local Hono deep-link smoke on port `4321`: `/`, `/widgets`, `/placements/new`,
  `/admin/widget-templates/123/edit`, `/launch-required` returned the Vite shell with runtime
  config injection.
- `PORT=4021 pnpm --filter @arcane/widgets start:hono` plus `GET /api/health`
- `PORT=4021 pnpm --filter @arcane/widgets start:hono` plus `POST /api/billing/webhook`
  missing-payload validation
- Compiled `start:hono` smoke on port `4331` with required env values present:
  - `GET /api/health` returned `200`
  - missing API route returned JSON `404`
  - `/launch-required` returned the Vite shell
  - `/widgets` returned the Vite shell with runtime config injection when a non-expired session
    cookie was present
  - Vite JS asset returned `200` with immutable cache headers
  - missing-session `/widgets` redirected to `/launch-required`
  - missing-session `GET /api/plan` returned `401`
  - invalid `POST /api/billing/webhook` payload returned `400`

Remaining work is tracked in ADR 0007. Manual BigCommerce embedded smoke is still required for
billing callbacks, auth callbacks, admin/entitlement checks, browser interaction checks, and iframe
gating before deploy/cutover confidence is complete.

---

## Completed — Optional Platform API Outbox — 2026-05-10

- [x] Widgets keeps runtime install/session, token, plan, billing, template, and placement data in
  its app-local DB.
- [x] Platform API is optional control-plane sync only; local `PlatformSyncEvent` rows queue
  install, uninstall, subscription/trial, billing, and usage summary events for retry.
- [x] `/api/internal/platform-sync` drains the outbox when `PLATFORM_API_URL` and
  `PLATFORM_API_TOKEN` are configured.
- [x] Cross-app banner context now reports explicit Platform availability/eligibility so UI does
  not confuse Platform outages with missing companion apps.

---

## Completed — Unified Billing Catalog — 2026-05-10

- [x] Widgets now uses an app-owned billing catalog backed by `@arcane/billing` for plan metadata,
  quotes, product-level resolution, entitlements, and channel policy helpers.
- [x] Free, Starter, Pro, and Plus stay public; Pro remains billable at `$49/month` with current
  Starter feature behavior plus Pro channel add-on pricing.
- [x] Existing `{ tier, channelIds }` routes remain compatible while also accepting canonical
  `{ planKey, channelIds, interval }` input.
- [x] Billing snapshots now include compact entitlement/channel metadata for Platform API sync, and
  billing UI copy is widget-specific.

---

## Completed — Platform API Lifecycle Sync — 2026-05-05

- [x] Install/load/uninstall callbacks now sync lifecycle state to Platform API via `@arcane/platform-client` when `PLATFORM_API_URL` and `PLATFORM_API_TOKEN` are configured.
- [x] Sync failures are non-fatal so BigCommerce lifecycle callbacks continue to rely on the app-local DB.

---

## Completed — Test Coverage + Docs (T2-5 follow-up) — 2026-05-05

- [x] `__tests__/admin-template-routes.test.ts` — expanded from 2 partial-update tests to full CRUD: GET list (incl. 403 on bad session), POST create (incl. missing-name, missing-slug, validation failure), GET single (incl. 404), PUT partial-update, DELETE for templates; GET list, POST create (incl. missing-name, missing-configJson), PUT, DELETE for configs (16 tests, up from 2)
- [x] `__tests__/billing-route-handlers.test.ts` — added billing edge-case tests: initial-purchase checkout with no existing subscription (resume from cancelled), no-billable-change 409, downgrade-via-immediate-checkout 409, stale non-pending billing return redirect (205 total, up from 201)
- [x] `knowledge/bigcommerce/billing-webhooks.md` — added "Uninstall-Safe Billing Retention" section covering Plan/BillingChange row survival, TRIALING/PAST_DUE/suspended semantics, and replay-safe checkout return guidance
- [x] `apps/widgets/docs/backlog.md` — marked all engineering and documentation backlog items done

---

## Completed — Docs Parity (T2-5) — 2026-05-04

`apps/widgets/docs/` brought to parity with `apps/duplicator/docs/`:

- [x] `docs/features.md` — plan-based feature breakdown (Free / Starter / Pro / Plus), entitlement matrix
- [x] `docs/workflows.md` — template enable/disable, placement creation/reorder/copy, merchant template authoring/edit, billing upgrade, admin template update push
- [x] `docs/data-model.md` — Prisma model reference for all 6 widget-specific models plus shared platform models
- [x] `docs/backlog.md` — product, engineering, and documentation backlog
- [x] `docs/security.md` — admin guard, embed security, plan enforcement boundaries, trust boundaries
- [x] `docs/known-gaps.md` — product limitations, coverage gaps, deferred work

`docs/index.md` updated to list all new docs.

---

# Current Task

## Goal
Build a new "Widget Templates" app replacing the old page-duplicator features. Merchants can
browse admin-curated templates, enable them per channel, place them in page regions via the BC
Widgets API, and (Plus+) upload their own widget templates.

## Status
**All phases complete. Service-layer tests added post-phases. Zero TS errors.**

Latest update (2026-04-22): expanded Schema Builder BigCommerce coverage. The builder now exposes
all documented widget UI input types, supports top-level `array` and `hidden` schema entries, and
round-trips nested array schemas and hidden settings through Builder/JSON mode.

Latest follow-up (2026-04-22): fixed admin widget template/config editing data loss. Partial admin
updates now preserve omitted template/config fields, and the admin template editor mounts the
uncontrolled Schema Builder with the fetched schema instead of an empty pre-effect value.

Latest follow-up (2026-04-22): fixed admin template disable behavior so disabling the last enabled
channel removes the store-scoped BigCommerce widget template from Page Builder. The app keeps the
BC template when another channel still uses it, and only clears the local UUID mapping after BC
delete succeeds or returns 404.

Latest follow-up (2026-04-22): added admin widget template source versions and per-store deployed
versions. BigCommerce-facing admin edits bump `WidgetTemplate.version`; merchant store instances
track the last pushed version and show an Update action in the widget manager when behind.

Latest follow-up (2026-04-22): constrained the Schema Builder to BigCommerce's singleton root schema
shape. Builder/JSON normalization now keeps only one top-level `tab` and one top-level `array`, and
the visual builder disables adding duplicates once one exists.

Latest follow-up (2026-04-22): expanded template update management. Admin templates now carry
merchant-facing version notes and compatibility flags, store deployments track last update attempts
and BigCommerce failures, and the widget manager exposes both per-template retry and bulk update of
outdated templates.

Latest follow-up (2026-04-22): restored merchant-created widget section visibility by using the
shared plan feature gate and keeping the section visible while plan tier data is unavailable or
malformed.

Latest follow-up (2026-04-22): replaced plain widget template HTML/CSS/JS and Storefront API Query
textareas with a shared CodeMirror editor. Admin and merchant editors now have line numbers, native
cursor positioning, syntax highlighting, tab indentation, and indent-preserving new lines.

Latest follow-up (2026-04-22): reorganized admin and merchant template editors into a two-column
desktop layout with schema editing on the left and metadata/code/query fields on the right. Template
variable chips now appear above the HTML/CSS/JS editor block.

Latest follow-up (2026-04-22): made template variable chips copy their Handlebars snippet on click.
Array schema variables now show `#each` snippets so nested fields are not presented as root-level
single variables.

Latest follow-up (2026-04-23): expanded template authoring UX and validation. Admin and merchant
editors now support insert-or-copy variables, reusable Handlebars snippets, grouped array-aware
variables, local draft recovery, unsaved-change warnings, sandbox previews, schema/code consistency
checks, and save/version change summaries. Template authoring payloads are also validated server-side.
Admin template source versions now use decimal versions and bump by `0.01`.

Latest follow-up (2026-04-23): extracted a shared template code workspace for admin and merchant
editors. HTML/CSS/JS tabs now stay mounted so cursor/undo/folds survive tab switches, the shared
CodeMirror surface adds Handlebars token highlighting, schema-aware autocomplete, inline
diagnostics, editor command buttons, wrapper-tag warnings for CSS/JS, and a side-by-side
preview/change-summary layout.

Latest follow-up (2026-04-23): expanded shared editor coverage and autocomplete behavior. The
template code panel now has jsdom component tests, the Handlebars autocomplete understands active
`#each` scope, `this.`, `../`, `{{else}}`, and full block closers, and loop-context suggestions now
prefer inline field references inside active array blocks.

Latest follow-up (2026-04-23): kept the template authoring flow code-first and pushed more shared
editor/schema integration into the common surfaces. The shared code panel now supports close-block,
next/previous diagnostic navigation, CSS/JS wrapper stripping, and schema jump actions from
variable chips and validation issues. The sandbox preview now understands top-level `{{else}}`
branches in `#if` / `#unless`, and the Schema Builder now round-trips field-level `conditional`
metadata as a dedicated property while accepting focus requests from the shared editor.

Latest follow-up (2026-04-24): improved Schema Builder normalization for complex pasted schemas.
Because BigCommerce renders widget settings in one Page Builder tab, pasted root tabs and array item
tabs are merged into one tab by appending/prefixing their sections instead of dropping them. JSON
mode now reports merge/skipped-array notices, and BigCommerce `conditional.key` / `IN` metadata is
understood by the field editor.

Latest follow-up (2026-04-24): rebuilt Schema Builder `element` fields as editable nested setting
groups. `typeMeta.controls.advanced.settings` now parses into child `BuilderField` entries, can be
added/edited/deleted/reordered visually, serializes back to BigCommerce schema without dropping
visibility/advanced metadata, and participates in variables, validation, preview data, and schema
focus.

Latest follow-up (2026-04-24): improved Schema Builder element UX. Main schema rows now summarize
element child counts, visibility, advanced group labels, defaults, and conditionals. The element
child-input editor uses grouped add menus, compact icon actions, and child row badges for defaults
and conditional rules.

Latest follow-up (2026-04-30): completed the monorepo compliance shared-package pass with
Duplicator. Stable auth, embed, token encryption, Unified Billing client/subscription helpers,
shared app-shell channel state, and common UI primitives now live in `packages/*`; app files keep
thin compatibility wrappers and app-specific Prisma/domain logic remains local.

Validation follow-up (2026-04-30): `pnpm --filter @arcane/widgets build` now passes with the
workspace-root Turbopack/output tracing config. Prisma found no pending migrations before the
Previous production build compiled, typechecked, and generated static pages.

## Phases Completed

### Phase 1 — Cleanup
- Removed DuplicationLog, RestorePoint, duplicateCount from Prisma schema.
- Stripped duplication helpers from `lib/db.ts` and `lib/services/bigcommerce-content.ts`.
- Rewrote `__tests__/db.test.ts` to cover only surviving helpers.
- Simplified `/api/bc/pages/route.ts` to GET-only.
- Updated `src/client/components/app-shell/app-nav.tsx` to Templates / Placements / Billing.
- Updated `src/client/components/feature-home/feature-home.tsx` to 3 feature cards.

### Phase 2 — Schema + Types
New Prisma models: `WidgetTemplate`, `WidgetConfig`, `StoreWidgetTemplate`, `ChannelTemplate`,
`MerchantWidgetTemplate`, `WidgetPlacement`.

`types/plan.ts`: added `storeHash` to `PlanInfo`; added `PlanFeatures` with `merchantTemplates`
and `placementHistory` flags.

### Phase 3 — Admin Panel
- `lib/admin-auth.ts`: `getAdminSession` enforces `ADMIN_STORE_HASH` env var.
- `lib/services/admin-templates.ts`: full CRUD for WidgetTemplate + WidgetConfig.
- `src/client/admin/layout.tsx`: server-component UI guard decodes cookie without DB.
- API routes under `src/server/routes/admin/widget-templates/**`.
- `hooks/use-admin-templates.ts`: SWR hooks with plain string URLs.

### Phase 4 — Template Browser
- `lib/services/channel-templates.ts`: list/enable/disable with lazy BC provisioning.
- `lib/services/plan-enforcer.ts`: `PLAN_LIMITS` + `canPerformAction`.
- API routes: `/api/widget-templates`, `/api/channels/[channelId]/templates/[id]/enable|disable`.
- `hooks/use-widget-templates.ts`: fixed to use plain string URLs (removed `withContext` misuse).
- `src/client/features/widgets/page.tsx` + `WidgetTemplateCard` + `TemplateTierBadge`.

### Phase 5 — Placements
- `lib/services/placements.ts`: create/update/delete/copy with BC Widgets API integration.
  - `createPlacement` provisions BC placement and stores `bcPlacementUuid`.
  - `deletePlacement` best-effort removes from BC then deletes local row.
  - `copyPlacementToChannel` clones placement to a different channel.
- API routes: `src/server/routes/placements/route.ts` (GET/POST), `[id]/route.ts` (PATCH/DELETE),
  `[id]/copy/route.ts` (POST).
- `hooks/use-placements.ts`: SWR hook + mutations with cache invalidation.
- `src/client/components/placements/placement-card.tsx`: card with Page Builder link, copy-to-channel
  dialog, and delete confirmation.
- `src/client/features/placements/page.tsx`: list grouped by pageTemplate.
- `src/client/features/placements/new/page.tsx`: placement creation form with page template selector,
  region selector (fetched from BC), entity id, label, and sort order.
- `src/server/routes/plan/route.ts` + `types/plan.ts`: added `storeHash` to plan response so UI can
  construct BC admin page builder deep links.

## Post-Phase Fixes Applied
- Added `handleApiError` alias to `lib/http.ts` (new route handlers used it before it existed).
- Used `Prisma.DbNull` for nullable `Json` columns in `admin-templates.ts` and `placements.ts`.
- Removed stale `plan.duplicateCount` reference from `billing-page.tsx`.
- Fixed `router.push(withContext(...))` type errors by converting route objects via `URLSearchParams`.
- Widened `onCopy` prop type to `Promise<unknown>` on placement card components.
- Installed `@dnd-kit/modifiers` and added missing shadcn `switch` + `dropdown-menu` components.
- Split admin widget template content from `templatePayload` into `templateHtml`, `templateCss`,
  `templateJs`, `storefrontApiQuery`, and `schema`; stale test fixtures and API-facing hook types
  now use the split shape.
- Added `20260420000000_add_widget_tables` so databases without the widget baseline can apply
  `20260421000000_split_template_payload`.
- Removed dead `src/client/components/admin/template-form-drawer.tsx`.
- Stabilized placement reorder callbacks by memoizing placement mutations and passing
  `reorderPlacements` directly to region groups.
- Added enabled and placement-count indicators to admin template cards; merchant template cards
  also show per-channel placement counts.
- Added store-scoped uninstall cleanup for `WidgetPlacement`, `ChannelTemplate`,
  `StoreWidgetTemplate`, and `MerchantWidgetTemplate`; `Plan` and `BillingChange` are retained.
- Fixed Schema Builder parent/child schema sync so generated schema object identity changes do
  not trigger repeated tab rehydration. The builder no longer emits an empty default schema on
  initial mount, and sortable section/field item arrays are memoized for dnd-kit.
- Expanded Schema Builder schema coverage for BigCommerce widget templates: all documented UI input
  types are selectable, `array` schemas can be added with nested tabs/sections/settings, and
  top-level `hidden` settings can be edited without dropping JSON defaults.
- Fixed admin widget template/config partial updates so Active toggles and other sparse updates do
  not clear omitted nullable fields such as schema, HTML/CSS/JS parts, config JSON, or style JSON.
- Fixed admin template edit initialization so existing schema/config data is available to the
  uncontrolled Schema Builder on first mount.
- Added admin template version tracking. `WidgetTemplate.version` increments when the BC payload
  changes, `StoreWidgetTemplate.version` records the version last pushed to a store, and merchants
  can push pending updates to BC with a `create_new_version` option.
- Constrained Schema Builder output to one top-level `tab` and one top-level `array`; pasted JSON is
  normalized before returning to builder mode or emitting schema.
- Added update-management metadata for admin templates and store deployments: version notes,
  compatibility level, last update attempt time, and last BigCommerce update error. The widget
  manager shows latest/store version state and supports bulk updating outdated templates.
- Restored the merchant-created widget section when plan data is still loading or invalid by
  normalizing the plan tier and using `canPerformAction(tier, 'merchantTemplates')`.
- Added a shared CodeMirror-backed `CodeEditor` for widget template code fields, including a small
  GraphQL stream highlighter for Storefront API Query.
- Reworked admin and merchant template editors so schema editing sits in the left column, all other
  fields sit in the right column, and template variables are visible above the HTML/CSS/JS editors.
- Made template variable chips clickable-to-copy and array-aware: array fields are shown as
  `{{#each arrayId}} {{fieldId}} {{/each}}` snippets instead of root-level fields.
- Added shared template authoring helpers for validation, mock preview rendering, schema/code
  consistency checks, grouped variables, snippets, local drafts, and change summaries.
- Extracted a shared `TemplateCodePanel` and `useTemplateAuthoringWorkspace` so admin and merchant
  editors share the same CodeMirror tabs, diagnostics, preview, query editor, and change-summary
  behavior instead of maintaining duplicate editor wiring.
- Added a pure `template-editor-autocomplete` helper so Handlebars completion behavior is shared,
  scope-aware, and unit-testable outside the CodeMirror wrapper.
- Added shared editor utilities for close-current-block and outer `<style>` / `<script>` wrapper
  stripping so shared command behavior stays in one place.
- Added schema/code linking between the shared code panel and the uncontrolled Schema Builder:
  variable chips and validation issues can request schema focus by semantic id/scope, and the
  builder scrolls and highlights the matching array, field, or hidden setting.
- Added first-class `conditional` round-tripping to `BuilderField`; the field editor now exposes a
  dedicated `conditional` JSON property instead of mixing it into `typeMeta`.
- Extended sandbox preview rendering to support top-level `{{else}}` branches inside `#if` and
  `#unless` blocks.
- Changed `WidgetTemplate.version` and `StoreWidgetTemplate.version` to `Float`; BigCommerce-facing
  admin template edits now increment source version by `0.01`.

## Service-Layer Tests Added
- `__tests__/channel-templates.test.ts` — tier locking, enable (lazy BC provision, UUID reuse), disable (last-channel BC deprovision).
- `__tests__/placements.test.ts` — source validation, 404/409 guards, BC UUID storage, best-effort delete, transaction reorder, copy-to-channel.
- `__tests__/merchant-templates.test.ts` — BC payload assembly from HTML/CSS/JS/query/schema parts, edit fetch/update, payload never stored, best-effort delete, store scoping.
- `__tests__/admin-templates.test.ts` — CRUD coverage for split template fields + `Prisma.DbNull` behaviour for nullable `styleJson`.
- `__tests__/uninstall-cleanup.test.ts` — uninstall revokes access and deletes store-scoped widget app rows without deleting billing history.
- `__tests__/schema-builder-utils.test.ts` — documented input-type list plus tab/array/hidden schema round-trip and singleton root schema coverage.
- `__tests__/template-authoring.test.ts` — array variable snippets, validation errors/warnings,
  editor diagnostics, wrapper-tag warnings, `unless` preview support, and `.01` version
  formatting/increment helpers.
- `__tests__/template-editor-autocomplete.test.ts` — active `#each` scope tracking plus
  `this.`/`../`/closer completion coverage for the shared Handlebars autocomplete helper.
- `__tests__/template-code-panel.test.tsx` — jsdom coverage for shared code-tab mounting, active
  editor command routing, wrap actions, wrapper stripping, schema-focus actions, and shared
  help/summary rendering.
- `__tests__/template-editor-utils.test.ts` — pure coverage for close-current-block detection and
  outer wrapper stripping helpers.
- `__tests__/admin-template-routes.test.ts` — partial admin template/config updates preserve omitted fields.
- Test count: 65 → 160.

## Key Invariants
- `withContext` returns `{ pathname, query }` for SPA navigation — never use in SWR keys or
  `fetch()` calls.
- BC template UUIDs are store-scoped. `StoreWidgetTemplate` tracks the per-store UUID; multiple
  channels share it.
- Disabling an admin template deprovisions the store-scoped BC widget template only when no other
  channel remains enabled. BigCommerce 404 clears stale local UUID mappings; other BC delete
  failures keep local state enabled so the merchant can retry.
- Admin template version bumps are limited to BigCommerce-facing fields: name, HTML/CSS/JS,
  storefront API query, and schema. Metadata-only edits do not force merchant store updates. Source
  and store template versions are `Float` values and bump by `0.01`.
- `StoreWidgetTemplate.version` means "last source template version pushed to this BC UUID"; if it
  is lower than `WidgetTemplate.version`, the widget manager should surface an Update action.
- BigCommerce widget schemas should emit at most one top-level `tab` and one top-level `array`.
  Pasted schemas with multiple tabs should merge their sections into the first tab, preserving
  source tab context in section labels. Hidden settings remain top-level entries and can contain
  multiple settings.
- `WidgetTemplate.versionNotes` and `compatibilityLevel` are merchant-facing metadata for the
  current source version. They do not bump template version by themselves.
- `StoreWidgetTemplate.lastUpdateAttemptAt` and `lastUpdateError` are retry/debug metadata for
  pushing admin template updates to BigCommerce. Successful updates clear `lastUpdateError`.
- Admin template rows store editable parts only. `buildBcTemplatePayload` assembles the BC
  `template`, `storefront_api_query`, and `schema` payload at provision time.
- Merchant template rows store only UUID + display metadata. HTML/CSS/JS/query/schema content is
  sent to BC and is never written to the app DB.
- Widget template HTML/CSS/JS and Storefront API Query editing should use the shared
  CodeMirror-backed `CodeEditor` so cursor positioning and rendered text come from the same editor
  engine.
- The shared code panel keeps HTML/CSS/JS editors mounted across tab switches; preserving cursor,
  undo history, and folds is part of the editor UX contract.
- Shared editor command buttons should remain centralized in `TemplateCodePanel` so admin and
  merchant flows stay behaviorally identical for wrap-if/unless/each, close block, comment,
  duplicate line, diagnostic navigation, and CSS/JS wrapper stripping.
- Template validation can emit editor-targeted diagnostics (`html`, `css`, `js`, `query`) for
  inline CodeMirror markers in addition to summary-panel messages.
- Template validation issues can optionally include a schema reference. When present, the shared
  validation panel should surface that context and allow jumping back to the schema builder.
- CSS and JS authoring fields should contain raw code only; `<style>` and `<script>` wrappers are
  added when assembling the BigCommerce payload and should be warned on if pasted into the editor.
- `BuilderField.conditional` is a first-class BigCommerce schema property and should round-trip
  separately from `typeMeta`.
- `element` fields are nested setting groups. Their `typeMeta.controls.advanced.settings` children
  should be treated like normal schema fields for visual editing, variables, validation, preview
  data, and serialization.
- Handlebars autocomplete should respect active array scope: inside `#each arrayId`, array fields
  are suggested as inline `{{fieldId}}`, root variables as `{{../rootId}}`, and `{{this.fieldId}}`
  remains available explicitly.
- The sandbox preview is intentionally a best-effort Handlebars subset. It supports `#if`,
  `#unless`, `#each`, and top-level `{{else}}`, but it is not a full Handlebars runtime.
- Merchant template edits fetch the current BC template for the editor and update BC with
  `create_new_version: true`, so existing placed widgets keep their saved template version.
- App uninstall cleanup deletes store-scoped widget rows but keeps the `Store`, `Plan`, and
  `BillingChange` records for reinstall and billing continuity.
- Placement delete is best-effort on the BC side so a 404 from BC does not block local cleanup.
- `assertPlanCoversChannel(accessToken, storeHash, channelId)` — signature takes accessToken first.

### Phase 6 — Merchant Templates (Plus+)
- `lib/services/merchant-templates.ts`: create (assemble HTML/CSS/JS/query/schema payload, provision to BC → store UUID only), list with placement counts, edit fetch from BC, update via BC `PUT`, delete (best-effort BC delete + local cleanup).
- API routes: `src/server/routes/merchant/templates/route.ts` (GET/POST) + `[id]/route.ts` (GET/PUT/DELETE).
  POST/PUT enforce `canPerformAction(tier, 'merchantTemplates')` — 403 for non-Plus stores.
- `hooks/use-merchant-templates.ts`: SWR list/detail hooks + create/update/delete mutations.
- `src/client/features/widgets/new-template/page.tsx`: Plus-only full-page editor for custom merchant
  templates using HTML/CSS/JS tabs, Storefront API Query, and the shared schema builder.
- `src/client/features/widgets/templates/[id]/edit/page.tsx`: edit route for custom merchant templates.
- `src/client/components/widgets/merchant-template-section.tsx`: list of merchant templates with Add Placement, Edit, Delete, and placement count. Shown only for Plus+ users.
- `src/client/features/widgets/page.tsx`: renders `MerchantTemplateSection` below admin templates when `plan.tier === 'plus'`.
- `src/client/features/placements/new/page.tsx`: accepts `?merchantTemplateId=N` in addition to `?configId=N`.

### Phase 7 — Polish
- `src/server/routes/health/route.ts`: GET returns `{ status: 'ok' }` with a `SELECT 1` DB liveness check, 503 on failure.
- `lib/services/placements.ts` + `src/server/routes/placements/reorder/route.ts`: batch `PATCH` that sets sortOrder 0,1,2… for a given ordered id list in a single Prisma transaction.
- `hooks/use-placements.ts`: added `reorderPlacements` mutation.
- `src/client/components/placements/sortable-placement-card.tsx`: wraps `PlacementCard` with `@dnd-kit/sortable` drag handle (GripVertical). Handle is a separate button so card action buttons still receive clicks.
- `src/client/features/placements/page.tsx` rewritten:
  - Groups placements by `pageTemplate · regionName`; each group is an independent `DndContext` + `SortableContext`.
  - Optimistic reorder: `arrayMove` updates local state immediately, rolls back on API failure.
  - Active/History toggle (button pair) shown for Starter+ users.
  - History view: all placements sorted newest-first with formatted `createdAt`/`updatedAt` timestamps.
  - Free plan upsell card shown below the active list when placements exist.

### Database Reset Follow-Up (2026-05-16)

- Replaced the historical Prisma migration chain with one fresh baseline migration:
  `prisma/migrations/20260516000000_init/migration.sql`.
- Reset the configured Widgets Postgres database and applied only the fresh baseline migration.
- Regenerated the Prisma client and verified `prisma migrate status` reports one migration with the
  database schema up to date.
- Verified all public app tables were empty after reset.

### Platform API Optionality Follow-Up (2026-05-16)

- `/api/uninstall` now treats Platform uninstall sync as fire-and-forget, matching install/load.
  Local BigCommerce uninstall cleanup completes even if optional Platform sync throws.
- Added route coverage proving uninstall still returns success when Platform sync fails.
- Added outbox coverage for both disabled Platform config and configured-but-failing Platform
  delivery. Missing config skips delivery; failed delivery marks the event failed for retry instead
  of throwing into merchant-facing flows.

### Schema Builder Regression Follow-Up (2026-05-16)

- Added component-level regression coverage for the visual Schema Builder add paths used by both
  admin templates and Plus merchant templates: root fields, array fields, hidden settings, and
  nested `element` advanced child inputs.
- Fixed Schema Builder form-control wiring uncovered while checking adjacent affected behavior:
  field dialogs now use per-instance input IDs, so nested element child dialogs no longer duplicate
  parent `Label`/`ID` control IDs, and hidden setting/default inputs are now label-associated.
- Fixed the live Hono/Vite dialog regression that kept Schema Builder field dialogs off-screen.
  Widgets now wraps shared `DialogContent` with app-local positioning classes so Tailwind emits the
  centering utilities used by all Widgets dialogs, including placements, template cards, and admin
  dialogs. Field editor dialogs also cap height and scroll inside the viewport.
- Verified the touched builder files with lint, typecheck, the Widgets test suite, and
  `build:hono`; compiled-server Chromium smoke now adds a root text field successfully.

### Shared Template Builder Follow-Up (2026-05-16)

- Extracted the shared visual schema builder, field editor dialog, template variables, CodeMirror
  editor wrapper, template code panel, autocomplete utilities, authoring validation helpers, and
  template version helpers into `@arcane/template-builder`.
- Widgets and Widget Creator now consume the same package surface instead of maintaining duplicated
  builder implementations.
- The shared Add Field action opens the field popup directly; users select the field type inside the
  popup.

### BigCommerce Load Callback Follow-Up (2026-05-24)

- Fixed the shared `@arcane/bigcommerce-auth` ESM interop with `jsonwebtoken`. The Hono `/api/load`
  path now gets past signed-payload verification and app-session JWT creation instead of failing
  before session persistence.
- Removed `react` and `react/jsx-runtime` tsconfig path aliases that pointed at `@types/react`
  declaration files. `tsx` uses tsconfig paths at runtime, so those aliases caused BigCommerce
  load to execute `@types/react/index.d.ts` and throw `index_d_module is not defined`.
- Removed the same unsafe declaration-file runtime alias for `@arcane/ui`; package types now resolve
  through normal workspace package metadata instead of a `paths` entry to `dist/index.d.ts`.
- Hono route errors now log the error name and stack so future embedded 500s identify the failing
  module instead of only logging the message.
- Rebuilt the Widgets Hono client/server bundles and verified `pnpm --filter @arcane/widgets
  build:hono`, `pnpm --filter @arcane/widgets smoke:hono`, and `pnpm --filter @arcane/widgets
  typecheck` pass. Also verified the `tsx` dev runtime reaches the expected database write step
  instead of the `index_d_module` failure.

### Billing Scroll Follow-Up (2026-05-24)

- Updated the routed billing page to fill the fixed embedded app shell with `min-h-0 flex-1` and
  move long billing content into an internal `overflow-y-auto` region. This avoids body/page scroll
  assumptions inside the BigCommerce iframe while keeping the billing header fixed.
- Confirmed the billing page still uses the shared billing flow: pending-checkout recovery,
  scheduled changes, cancellation, free-channel selection, and the shared `PlanSelector` with the
  Widgets billing catalog.
- The shared `@arcane/ui` `PlanSelector` now treats selecting the already-current Free card as a
  local no-op/reset, so previewing a paid plan and returning to Free does not call the cancellation
  flow while Widgets is already on Free.
- The billing page and `/api/billing/cancel` route also guard the already-free state directly. A
  stray cancellation request for a free store now returns a successful no-op instead of logging
  "This store does not have an active subscription to cancel."
- Added Widgets-side regression coverage for the shared selector because Widgets, Duplicator, and
  Widget Creator all consume the same component.
- Verified `pnpm --filter @arcane/widgets typecheck` and `pnpm --filter @arcane/widgets build:hono`
  pass.
