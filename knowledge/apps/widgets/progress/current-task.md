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

## Phases Completed

### Phase 1 — Cleanup
- Removed DuplicationLog, RestorePoint, duplicateCount from Prisma schema.
- Stripped duplication helpers from `lib/db.ts` and `lib/services/bigcommerce-content.ts`.
- Rewrote `__tests__/db.test.ts` to cover only surviving helpers.
- Simplified `/api/bc/pages/route.ts` to GET-only.
- Updated `app/components/app-shell/app-nav.tsx` to Templates / Placements / Billing.
- Updated `app/components/feature-home/feature-home.tsx` to 3 feature cards.

### Phase 2 — Schema + Types
New Prisma models: `WidgetTemplate`, `WidgetConfig`, `StoreWidgetTemplate`, `ChannelTemplate`,
`MerchantWidgetTemplate`, `WidgetPlacement`.

`types/plan.ts`: added `storeHash` to `PlanInfo`; added `PlanFeatures` with `merchantTemplates`
and `placementHistory` flags.

### Phase 3 — Admin Panel
- `lib/admin-auth.ts`: `getAdminSession` enforces `ADMIN_STORE_HASH` env var.
- `lib/services/admin-templates.ts`: full CRUD for WidgetTemplate + WidgetConfig.
- `app/admin/layout.tsx`: server-component UI guard decodes cookie without DB.
- API routes under `app/api/admin/widget-templates/**`.
- `hooks/use-admin-templates.ts`: SWR hooks with plain string URLs.

### Phase 4 — Template Browser
- `lib/services/channel-templates.ts`: list/enable/disable with lazy BC provisioning.
- `lib/services/plan-enforcer.ts`: `PLAN_LIMITS` + `canPerformAction`.
- API routes: `/api/widget-templates`, `/api/channels/[channelId]/templates/[id]/enable|disable`.
- `hooks/use-widget-templates.ts`: fixed to use plain string URLs (removed `withContext` misuse).
- `app/(features)/widgets/page.tsx` + `WidgetTemplateCard` + `TemplateTierBadge`.

### Phase 5 — Placements
- `lib/services/placements.ts`: create/update/delete/copy with BC Widgets API integration.
  - `createPlacement` provisions BC placement and stores `bcPlacementUuid`.
  - `deletePlacement` best-effort removes from BC then deletes local row.
  - `copyPlacementToChannel` clones placement to a different channel.
- API routes: `app/api/placements/route.ts` (GET/POST), `[id]/route.ts` (PATCH/DELETE),
  `[id]/copy/route.ts` (POST).
- `hooks/use-placements.ts`: SWR hook + mutations with cache invalidation.
- `app/components/placements/placement-card.tsx`: card with Page Builder link, copy-to-channel
  dialog, and delete confirmation.
- `app/(features)/placements/page.tsx`: list grouped by pageTemplate.
- `app/(features)/placements/new/page.tsx`: placement creation form with page template selector,
  region selector (fetched from BC), entity id, label, and sort order.
- `app/api/plan/route.ts` + `types/plan.ts`: added `storeHash` to plan response so UI can
  construct BC admin page builder deep links.

## Post-Phase Fixes Applied
- Added `handleApiError` alias to `lib/http.ts` (new route handlers used it before it existed).
- Used `Prisma.DbNull` for nullable `Json` columns in `admin-templates.ts` and `placements.ts`.
- Removed stale `plan.duplicateCount` reference from `billing-page.tsx`.
- Fixed `router.push(withContext(...))` type errors — App Router only accepts strings; converted via `URLSearchParams`.
- Widened `onCopy` prop type to `Promise<unknown>` on placement card components.
- Installed `@dnd-kit/modifiers` and added missing shadcn `switch` + `dropdown-menu` components.
- Split admin widget template content from `templatePayload` into `templateHtml`, `templateCss`,
  `templateJs`, `storefrontApiQuery`, and `schema`; stale test fixtures and API-facing hook types
  now use the split shape.
- Added `20260420000000_add_widget_tables` so databases without the widget baseline can apply
  `20260421000000_split_template_payload`.
- Removed dead `app/components/admin/template-form-drawer.tsx`.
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
- `withContext` returns `{ pathname, query }` for Next.js navigation — never use in SWR keys or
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
- API routes: `app/api/merchant/templates/route.ts` (GET/POST) + `[id]/route.ts` (GET/PUT/DELETE).
  POST/PUT enforce `canPerformAction(tier, 'merchantTemplates')` — 403 for non-Plus stores.
- `hooks/use-merchant-templates.ts`: SWR list/detail hooks + create/update/delete mutations.
- `app/(features)/widgets/new-template/page.tsx`: Plus-only full-page editor for custom merchant
  templates using HTML/CSS/JS tabs, Storefront API Query, and the shared schema builder.
- `app/(features)/widgets/templates/[id]/edit/page.tsx`: edit route for custom merchant templates.
- `app/components/widgets/merchant-template-section.tsx`: list of merchant templates with Add Placement, Edit, Delete, and placement count. Shown only for Plus+ users.
- `app/(features)/widgets/page.tsx`: renders `MerchantTemplateSection` below admin templates when `plan.tier === 'plus'`.
- `app/(features)/placements/new/page.tsx`: accepts `?merchantTemplateId=N` in addition to `?configId=N`.

### Phase 7 — Polish
- `app/api/health/route.ts`: GET returns `{ status: 'ok' }` with a `SELECT 1` DB liveness check, 503 on failure.
- `lib/services/placements.ts` + `app/api/placements/reorder/route.ts`: batch `PATCH` that sets sortOrder 0,1,2… for a given ordered id list in a single Prisma transaction.
- `hooks/use-placements.ts`: added `reorderPlacements` mutation.
- `app/components/placements/sortable-placement-card.tsx`: wraps `PlacementCard` with `@dnd-kit/sortable` drag handle (GripVertical). Handle is a separate button so card action buttons still receive clicks.
- `app/(features)/placements/page.tsx` rewritten:
  - Groups placements by `pageTemplate · regionName`; each group is an independent `DndContext` + `SortableContext`.
  - Optimistic reorder: `arrayMove` updates local state immediately, rolls back on API failure.
  - Active/History toggle (button pair) shown for Starter+ users.
  - History view: all placements sorted newest-first with formatted `createdAt`/`updatedAt` timestamps.
  - Free plan upsell card shown below the active list when placements exist.
